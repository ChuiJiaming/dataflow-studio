-- CreateEnum
CREATE TYPE "StudentScopeType" AS ENUM ('ALL', 'GRADE');

-- AlterTable
ALTER TABLE "stat_tasks"
ADD COLUMN "student_scope_type" "StudentScopeType" NOT NULL DEFAULT 'ALL',
ADD COLUMN "student_scope_grade" VARCHAR(16);

-- AlterTable
ALTER TABLE "stat_task_results"
ADD COLUMN "condition_checks" JSONB,
ADD COLUMN "selection_reason" JSONB,
ADD COLUMN "analysis_signals" JSONB;
