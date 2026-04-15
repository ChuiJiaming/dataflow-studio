-- CreateEnum
CREATE TYPE "RunAiReportStatus" AS ENUM ('QUEUED', 'PROCESSING', 'SUCCESS', 'PARTIAL', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "LlmUsageCallType" AS ENUM ('STUDENT_SUMMARY', 'RUN_REPORT');

-- CreateEnum
CREATE TYPE "LlmUsageTriggerSource" AS ENUM ('AUTO_BATCH', 'MANUAL');

-- AlterTable
ALTER TABLE "llm_model_configs"
ADD COLUMN "report_model_id" VARCHAR(128),
ADD COLUMN "run_report_prompt" TEXT;

-- CreateTable
CREATE TABLE "stat_run_ai_reports" (
    "id" BIGSERIAL NOT NULL,
    "run_id" BIGINT NOT NULL,
    "status" "RunAiReportStatus" NOT NULL DEFAULT 'QUEUED',
    "total_candidates" INTEGER NOT NULL DEFAULT 0,
    "processed_count" INTEGER NOT NULL DEFAULT 0,
    "success_count" INTEGER NOT NULL DEFAULT 0,
    "failure_count" INTEGER NOT NULL DEFAULT 0,
    "failed_student_nos" JSONB,
    "report_model_id" VARCHAR(128),
    "report_prompt_hash" VARCHAR(64),
    "report_context_hash" VARCHAR(64),
    "report_text" TEXT,
    "student_input_tokens" INTEGER NOT NULL DEFAULT 0,
    "student_output_tokens" INTEGER NOT NULL DEFAULT 0,
    "report_input_tokens" INTEGER NOT NULL DEFAULT 0,
    "report_output_tokens" INTEGER NOT NULL DEFAULT 0,
    "total_tokens" INTEGER NOT NULL DEFAULT 0,
    "requested_by" VARCHAR(64),
    "started_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stat_run_ai_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "llm_usage_logs" (
    "id" BIGSERIAL NOT NULL,
    "run_id" BIGINT,
    "student_no" VARCHAR(32),
    "call_type" "LlmUsageCallType" NOT NULL,
    "trigger_source" "LlmUsageTriggerSource" NOT NULL,
    "model_id" VARCHAR(128) NOT NULL,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "total_tokens" INTEGER NOT NULL DEFAULT 0,
    "usage_available" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "llm_usage_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uk_run_ai_report_run" ON "stat_run_ai_reports"("run_id");

-- CreateIndex
CREATE INDEX "idx_run_ai_report_status_time" ON "stat_run_ai_reports"("status", "updated_at");

-- CreateIndex
CREATE INDEX "idx_llm_usage_run_time" ON "llm_usage_logs"("run_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_llm_usage_model_time" ON "llm_usage_logs"("model_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_llm_usage_type_time" ON "llm_usage_logs"("call_type", "created_at");

-- AddForeignKey
ALTER TABLE "stat_run_ai_reports"
ADD CONSTRAINT "stat_run_ai_reports_run_id_fkey"
FOREIGN KEY ("run_id") REFERENCES "stat_task_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "llm_usage_logs"
ADD CONSTRAINT "llm_usage_logs_run_id_fkey"
FOREIGN KEY ("run_id") REFERENCES "stat_task_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "llm_usage_logs"
ADD CONSTRAINT "llm_usage_logs_student_no_fkey"
FOREIGN KEY ("student_no") REFERENCES "students"("student_no") ON DELETE SET NULL ON UPDATE CASCADE;
