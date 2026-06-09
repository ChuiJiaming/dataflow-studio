-- CreateTable
CREATE TABLE "llm_model_configs" (
    "id" BIGSERIAL NOT NULL,
    "singleton_key" VARCHAR(16) NOT NULL DEFAULT 'default',
    "api_base_url" VARCHAR(512),
    "api_key_encrypted" TEXT,
    "selected_model_id" VARCHAR(128),
    "student_summary_prompt" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "llm_model_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stat_run_student_summaries" (
    "id" BIGSERIAL NOT NULL,
    "run_id" BIGINT NOT NULL,
    "student_no" VARCHAR(32) NOT NULL,
    "model_id" VARCHAR(128) NOT NULL,
    "prompt_hash" VARCHAR(64) NOT NULL,
    "context_hash" VARCHAR(64) NOT NULL,
    "summary_text" TEXT NOT NULL,
    "context_payload" JSONB,
    "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stat_run_student_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uk_llm_model_config_singleton" ON "llm_model_configs"("singleton_key");

-- CreateIndex
CREATE UNIQUE INDEX "uk_run_student_summary" ON "stat_run_student_summaries"("run_id", "student_no");

-- CreateIndex
CREATE INDEX "idx_run_student_summary_run_time" ON "stat_run_student_summaries"("run_id", "generated_at");

-- AddForeignKey
ALTER TABLE "stat_run_student_summaries"
ADD CONSTRAINT "stat_run_student_summaries_run_id_fkey"
FOREIGN KEY ("run_id") REFERENCES "stat_task_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stat_run_student_summaries"
ADD CONSTRAINT "stat_run_student_summaries_student_no_fkey"
FOREIGN KEY ("student_no") REFERENCES "students"("student_no") ON DELETE RESTRICT ON UPDATE CASCADE;
