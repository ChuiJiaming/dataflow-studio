-- AlterTable
ALTER TABLE "llm_model_configs"
ADD COLUMN IF NOT EXISTS "chat_enabled" BOOLEAN NOT NULL DEFAULT true;
