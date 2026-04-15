import { TaskRunStatus } from "@prisma/client";

import type { Viewer } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import {
  canAccessCounselorByRole,
  canReadSystemConfigByRole,
  canWriteBusinessByRole,
  canWriteSystemConfigByRole,
  isCollegeRestrictedRole,
  normalizeCollegeCodes,
  resolveEffectiveAppRole,
  type EffectiveAppRole,
} from "@/lib/role-scope";

export type ViewerAccessScope = {
  role: EffectiveAppRole;
  canReadSystemConfig: boolean;
  canWriteSystemConfig: boolean;
  canWriteBusiness: boolean;
  canAccessCounselor: boolean;
  isCollegeRestricted: boolean;
  collegeCodes: string[];
};

export type ScopedRunAccess = {
  visibleRunId: bigint | null;
  reason: "OK" | "EMPTY_SCOPE" | "NO_SUCCESS_RUN" | "NOT_LATEST";
};

export function resolveViewerAccessScope(
  viewer: Pick<Viewer, "roleCodes" | "collegeScopes">
): ViewerAccessScope {
  const role = resolveEffectiveAppRole(viewer.roleCodes);
  const isCollegeRestricted = isCollegeRestrictedRole(role);

  return {
    role,
    canReadSystemConfig: canReadSystemConfigByRole(role),
    canWriteSystemConfig: canWriteSystemConfigByRole(role),
    canWriteBusiness: canWriteBusinessByRole(role),
    canAccessCounselor: canAccessCounselorByRole(role),
    isCollegeRestricted,
    collegeCodes: isCollegeRestricted ? normalizeCollegeCodes(viewer.collegeScopes ?? []) : [],
  };
}

export function isEmptyCollegeScope(scope: ViewerAccessScope) {
  return scope.isCollegeRestricted && scope.collegeCodes.length === 0;
}

export function resolveScopedCollegeCodes(input: {
  scope: ViewerAccessScope;
  requestedCollegeCode?: string | null;
}) {
  if (!input.scope.isCollegeRestricted) {
    return null;
  }

  const requested = input.requestedCollegeCode?.trim().toLowerCase() ?? "";
  if (!requested) {
    return input.scope.collegeCodes;
  }

  return input.scope.collegeCodes.filter((code) => code.toLowerCase().includes(requested));
}

export async function getLatestSuccessfulRunId() {
  const run = await prisma.statTaskRun.findFirst({
    where: {
      status: TaskRunStatus.SUCCESS,
    },
    select: {
      id: true,
    },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
  });

  return run?.id ?? null;
}

export async function resolveScopedRunAccess(input: {
  scope: ViewerAccessScope;
  requestedRunId?: bigint | null;
}): Promise<ScopedRunAccess> {
  if (!input.scope.isCollegeRestricted) {
    return {
      visibleRunId: input.requestedRunId ?? null,
      reason: "OK",
    };
  }

  if (isEmptyCollegeScope(input.scope)) {
    return {
      visibleRunId: null,
      reason: "EMPTY_SCOPE",
    };
  }

  const latestRunId = await getLatestSuccessfulRunId();
  if (!latestRunId) {
    return {
      visibleRunId: null,
      reason: "NO_SUCCESS_RUN",
    };
  }

  if (input.requestedRunId && input.requestedRunId !== latestRunId) {
    return {
      visibleRunId: null,
      reason: "NOT_LATEST",
    };
  }

  return {
    visibleRunId: latestRunId,
    reason: "OK",
  };
}

export async function isRunVisibleToScope(input: {
  runId: bigint;
  scope: ViewerAccessScope;
}) {
  if (!input.scope.isCollegeRestricted) {
    return true;
  }

  if (isEmptyCollegeScope(input.scope)) {
    return false;
  }

  const latestRunId = await getLatestSuccessfulRunId();
  if (!latestRunId) {
    return false;
  }

  return latestRunId === input.runId;
}

export async function getScopedRunIdForCollegeScope(scope: ViewerAccessScope) {
  if (!scope.isCollegeRestricted || isEmptyCollegeScope(scope)) {
    return null;
  }
  return getLatestSuccessfulRunId();
}

export function isCollegeCodeVisibleToScope(input: {
  scope: ViewerAccessScope;
  collegeCode?: string | null;
}) {
  if (!input.scope.isCollegeRestricted) {
    return true;
  }

  const collegeCode = input.collegeCode?.trim();
  if (!collegeCode) {
    return false;
  }

  return input.scope.collegeCodes.some(
    (item) => item.toLowerCase() === collegeCode.toLowerCase()
  );
}

export function resolveScopedCollegeCodeExact(input: {
  scope: ViewerAccessScope;
  requestedCollegeCode?: string | null;
}) {
  if (!input.scope.isCollegeRestricted) {
    return input.requestedCollegeCode?.trim() || null;
  }

  if (isEmptyCollegeScope(input.scope)) {
    return "__NO_VISIBLE_COLLEGE__";
  }

  const requestedCollegeCode = input.requestedCollegeCode?.trim();
  if (!requestedCollegeCode) {
    return null;
  }

  const matched = input.scope.collegeCodes.find(
    (item) => item.toLowerCase() === requestedCollegeCode.toLowerCase()
  );

  return matched ?? "__NO_VISIBLE_COLLEGE__";
}

export async function isStudentVisibleToScope(input: {
  studentNo: string;
  scope: ViewerAccessScope;
}) {
  if (!input.scope.isCollegeRestricted) {
    return true;
  }

  if (isEmptyCollegeScope(input.scope)) {
    return false;
  }

  const matched = await prisma.student.findFirst({
    where: {
      studentNo: input.studentNo,
      collegeCode: {
        in: input.scope.collegeCodes,
      },
    },
    select: {
      studentNo: true,
    },
  });

  return Boolean(matched);
}

export async function listStudentNosInScope(scope: ViewerAccessScope) {
  if (!scope.isCollegeRestricted) {
    return null;
  }

  if (isEmptyCollegeScope(scope)) {
    return [];
  }

  const rows = await prisma.student.findMany({
    where: {
      collegeCode: {
        in: scope.collegeCodes,
      },
    },
    select: {
      studentNo: true,
    },
  });

  return rows.map((item) => item.studentNo);
}
