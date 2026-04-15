-- AlterTable
ALTER TABLE "stat_run_ai_reports"
ADD COLUMN "student_phase_started_at" TIMESTAMP(3),
ADD COLUMN "student_phase_finished_at" TIMESTAMP(3),
ADD COLUMN "report_phase_started_at" TIMESTAMP(3),
ADD COLUMN "report_phase_finished_at" TIMESTAMP(3);
