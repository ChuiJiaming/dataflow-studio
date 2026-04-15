-- CreateEnum
CREATE TYPE "StudentStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'GRADUATED');

-- CreateEnum
CREATE TYPE "TxnStatus" AS ENUM ('SUCCESS', 'FAILED', 'REVERSED', 'CANCELED');

-- CreateEnum
CREATE TYPE "RuleStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "TaskRunMode" AS ENUM ('MANUAL', 'SCHEDULED');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('ENABLED', 'DISABLED');

-- CreateEnum
CREATE TYPE "TaskRunStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCESS', 'FAILED');

-- CreateEnum
CREATE TYPE "SummaryDimensionType" AS ENUM ('COLLEGE', 'MAJOR', 'GRADE');

-- CreateEnum
CREATE TYPE "ExportType" AS ENUM ('CANDIDATE_LIST', 'SUMMARY');

-- CreateEnum
CREATE TYPE "ExportStatus" AS ENUM ('PENDING', 'PROCESSING', 'SUCCESS', 'FAILED');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('LOGIN', 'QUERY', 'EXPORT', 'TASK_RUN');

-- CreateEnum
CREATE TYPE "RoleCode" AS ENUM ('ADMIN', 'FUNDING_STAFF', 'COUNSELOR', 'AUDITOR');

-- CreateTable
CREATE TABLE "user" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "students" (
    "student_no" VARCHAR(32) NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "college_code" VARCHAR(32) NOT NULL,
    "college_name" VARCHAR(128) NOT NULL,
    "major_name" VARCHAR(128) NOT NULL,
    "grade" VARCHAR(16) NOT NULL,
    "class_name" VARCHAR(64) NOT NULL,
    "status" "StudentStatus" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pk_students" PRIMARY KEY ("student_no")
);

-- CreateTable
CREATE TABLE "counselor_classes" (
    "id" BIGSERIAL NOT NULL,
    "counselor_no" VARCHAR(32) NOT NULL,
    "counselor_name" VARCHAR(64) NOT NULL,
    "grade" VARCHAR(16) NOT NULL,
    "class_name" VARCHAR(64) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "counselor_classes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card_transactions" (
    "id" BIGSERIAL NOT NULL,
    "source_txn_id" VARCHAR(64) NOT NULL,
    "student_no" VARCHAR(32) NOT NULL,
    "txn_time" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "terminal_name" VARCHAR(128),
    "txn_type" VARCHAR(32) NOT NULL,
    "txn_status" "TxnStatus" NOT NULL DEFAULT 'SUCCESS',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "card_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stat_rules" (
    "id" BIGSERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "status" "RuleStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stat_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stat_rule_conditions" (
    "id" BIGSERIAL NOT NULL,
    "rule_id" BIGINT NOT NULL,
    "metric_key" VARCHAR(64) NOT NULL,
    "operator" VARCHAR(8) NOT NULL,
    "threshold_value" DECIMAL(12,2) NOT NULL,
    "logic_group" VARCHAR(8) NOT NULL DEFAULT 'AND',

    CONSTRAINT "stat_rule_conditions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stat_tasks" (
    "id" BIGSERIAL NOT NULL,
    "task_name" VARCHAR(128) NOT NULL,
    "rule_id" BIGINT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "run_mode" "TaskRunMode" NOT NULL,
    "schedule_cron" VARCHAR(128),
    "status" "TaskStatus" NOT NULL DEFAULT 'ENABLED',
    "created_by" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stat_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stat_task_runs" (
    "id" BIGSERIAL NOT NULL,
    "task_id" BIGINT NOT NULL,
    "run_no" VARCHAR(32) NOT NULL,
    "data_watermark" TIMESTAMP(3) NOT NULL,
    "started_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),
    "status" "TaskRunStatus" NOT NULL DEFAULT 'PENDING',
    "error_message" TEXT,
    "triggered_by" VARCHAR(64),

    CONSTRAINT "stat_task_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stat_task_results" (
    "id" BIGSERIAL NOT NULL,
    "run_id" BIGINT NOT NULL,
    "student_no" VARCHAR(32) NOT NULL,
    "total_txn_count" INTEGER NOT NULL,
    "total_amount" DECIMAL(12,2) NOT NULL,
    "consume_days" INTEGER NOT NULL,
    "avg_monthly_txn_count" DECIMAL(12,2) NOT NULL,
    "avg_daily_amount" DECIMAL(12,2) NOT NULL,
    "is_candidate" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stat_task_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stat_task_summaries" (
    "id" BIGSERIAL NOT NULL,
    "run_id" BIGINT NOT NULL,
    "dimension_type" "SummaryDimensionType" NOT NULL,
    "dimension_value" VARCHAR(128) NOT NULL,
    "candidate_count" INTEGER NOT NULL,
    "student_count" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stat_task_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "export_jobs" (
    "id" BIGSERIAL NOT NULL,
    "run_id" BIGINT NOT NULL,
    "export_type" "ExportType" NOT NULL,
    "status" "ExportStatus" NOT NULL DEFAULT 'PENDING',
    "file_path" VARCHAR(255),
    "requested_by" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "export_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "user_id" VARCHAR(64),
    "action" "AuditAction" NOT NULL,
    "resource_type" VARCHAR(64),
    "resource_id" VARCHAR(128),
    "request_payload" JSONB,
    "ip" VARCHAR(64),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" BIGSERIAL NOT NULL,
    "code" "RoleCode" NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" BIGSERIAL NOT NULL,
    "user_id" TEXT NOT NULL,
    "role_id" BIGINT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE INDEX "session_userId_idx" ON "session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_key" ON "session"("token");

-- CreateIndex
CREATE INDEX "account_userId_idx" ON "account"("userId");

-- CreateIndex
CREATE INDEX "verification_identifier_idx" ON "verification"("identifier");

-- CreateIndex
CREATE INDEX "idx_students_college_grade" ON "students"("college_code", "grade");

-- CreateIndex
CREATE UNIQUE INDEX "uk_counselor_class" ON "counselor_classes"("counselor_no", "grade", "class_name");

-- CreateIndex
CREATE UNIQUE INDEX "uk_card_txn_source" ON "card_transactions"("source_txn_id");

-- CreateIndex
CREATE INDEX "idx_card_txn_student_time" ON "card_transactions"("student_no", "txn_time");

-- CreateIndex
CREATE INDEX "idx_card_txn_time" ON "card_transactions"("txn_time");

-- CreateIndex
CREATE UNIQUE INDEX "stat_rules_name_key" ON "stat_rules"("name");

-- CreateIndex
CREATE UNIQUE INDEX "uk_rule_metric" ON "stat_rule_conditions"("rule_id", "metric_key");

-- CreateIndex
CREATE INDEX "idx_stat_tasks_rule" ON "stat_tasks"("rule_id");

-- CreateIndex
CREATE UNIQUE INDEX "uk_task_run_no" ON "stat_task_runs"("task_id", "run_no");

-- CreateIndex
CREATE INDEX "idx_results_run_candidate" ON "stat_task_results"("run_id", "is_candidate");

-- CreateIndex
CREATE UNIQUE INDEX "uk_run_student" ON "stat_task_results"("run_id", "student_no");

-- CreateIndex
CREATE UNIQUE INDEX "uk_summary_dimension" ON "stat_task_summaries"("run_id", "dimension_type", "dimension_value");

-- CreateIndex
CREATE INDEX "idx_export_jobs_run" ON "export_jobs"("run_id");

-- CreateIndex
CREATE INDEX "idx_audit_user_time" ON "audit_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_audit_action_time" ON "audit_logs"("action", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE INDEX "idx_user_roles_role" ON "user_roles"("role_id");

-- CreateIndex
CREATE UNIQUE INDEX "uk_user_role" ON "user_roles"("user_id", "role_id");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_transactions" ADD CONSTRAINT "fk_card_txn_student" FOREIGN KEY ("student_no") REFERENCES "students"("student_no") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stat_rule_conditions" ADD CONSTRAINT "stat_rule_conditions_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "stat_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stat_tasks" ADD CONSTRAINT "stat_tasks_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "stat_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stat_task_runs" ADD CONSTRAINT "stat_task_runs_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "stat_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stat_task_results" ADD CONSTRAINT "stat_task_results_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "stat_task_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stat_task_results" ADD CONSTRAINT "stat_task_results_student_no_fkey" FOREIGN KEY ("student_no") REFERENCES "students"("student_no") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stat_task_summaries" ADD CONSTRAINT "stat_task_summaries_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "stat_task_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "stat_task_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
