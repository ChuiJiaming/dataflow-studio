export type EffectiveAppRole =
  | "ADMIN"
  | "DEMO_OPERATOR"
  | "SCHOOL_ADMIN"
  | "COLLEGE_ADMIN";

export function normalizeCollegeCodes(
  collegeCodes: Array<string | null | undefined>
): string[] {
  return Array.from(
    new Set(
      collegeCodes
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter((item) => item.length > 0)
    )
  );
}

export function resolveEffectiveAppRole(
  roleCodes: Array<string | null | undefined>
): EffectiveAppRole {
  const normalized = new Set(
    roleCodes
      .map((item) => (typeof item === "string" ? item.trim().toUpperCase() : ""))
      .filter((item) => item.length > 0)
  );

  if (normalized.has("ADMIN")) {
    return "ADMIN";
  }
  if (normalized.has("FUNDING_STAFF")) {
    return "DEMO_OPERATOR";
  }
  if (normalized.has("SCHOOL_ADMIN") || normalized.has("AUDITOR")) {
    return "SCHOOL_ADMIN";
  }
  if (normalized.has("COLLEGE_ADMIN") || normalized.has("COUNSELOR")) {
    return "COLLEGE_ADMIN";
  }

  // Safe default for unknown/missing role: most restrictive profile.
  return "COLLEGE_ADMIN";
}

export function canReadSystemConfigByRole(role: EffectiveAppRole) {
  return role === "ADMIN" || role === "DEMO_OPERATOR";
}

export function canWriteSystemConfigByRole(role: EffectiveAppRole) {
  return role === "ADMIN";
}

export function canWriteBusinessByRole(role: EffectiveAppRole) {
  return role !== "COLLEGE_ADMIN";
}

export function canAccessCounselorByRole(role: EffectiveAppRole) {
  return role !== "COLLEGE_ADMIN";
}

export function isCollegeRestrictedRole(role: EffectiveAppRole) {
  return role === "COLLEGE_ADMIN";
}
