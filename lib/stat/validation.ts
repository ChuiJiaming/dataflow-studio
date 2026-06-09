import { StudentScopeType, TaskStatus } from "@prisma/client";
import { z } from "zod";

import { windowDaysInclusive } from "@/lib/stat/window";

export const createTaskSchema = z
  .object({
    taskName: z.string().trim().min(1).max(128),
    ruleId: z.coerce.bigint().positive(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    studentScopeType: z.nativeEnum(StudentScopeType).default(StudentScopeType.ALL),
    studentScopeGrade: z.string().trim().max(16).optional().nullable(),
    status: z.nativeEnum(TaskStatus).optional(),
    createdBy: z.string().trim().min(1).max(64),
  })
  .superRefine((data, ctx) => {
    if (data.endDate < data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endDate"],
        message: "endDate must be greater than or equal to startDate",
      });
    }

    if (windowDaysInclusive(data.startDate, data.endDate) <= 30) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endDate"],
        message: "date window must be greater than 30 days",
      });
    }

    if (
      data.studentScopeType === StudentScopeType.GRADE &&
      !data.studentScopeGrade?.trim()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["studentScopeGrade"],
        message: "studentScopeGrade is required when studentScopeType is GRADE",
      });
    }
  });

export const triggerRunSchema = z.object({
  triggeredBy: z.string().trim().min(1).max(64).optional(),
});

export const pagingSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
