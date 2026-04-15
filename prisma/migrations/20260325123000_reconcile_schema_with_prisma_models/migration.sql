-- Reconcile migration history with current Prisma schema.
-- This migration makes clean-production bootstrap (migrate deploy) align with runtime models.

-- Create missing enums used by chat models.
DO $$
BEGIN
  CREATE TYPE "ChatMessageRole" AS ENUM ('USER', 'ASSISTANT');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "ChatPublishStatus" AS ENUM ('DISABLED', 'ACTIVE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TYPE "LlmUsageCallType" ADD VALUE 'CHAT_ASSISTANT';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Align core table/index definitions with the current data model.
ALTER TABLE "api_access_tokens" DROP CONSTRAINT IF EXISTS "api_access_tokens_user_id_fkey";

DROP INDEX IF EXISTS "uk_card_txn_source";
DROP INDEX IF EXISTS "uk_counselor_class";
DROP INDEX IF EXISTS "uk_stat_rules_single_default";

ALTER TABLE "api_access_tokens"
  ALTER COLUMN "user_id" TYPE VARCHAR(64);

ALTER TABLE "card_transactions"
  DROP CONSTRAINT IF EXISTS "card_transactions_pkey",
  ALTER COLUMN "id" DROP DEFAULT,
  ALTER COLUMN "id" TYPE VARCHAR(200),
  ALTER COLUMN "source_txn_id" TYPE VARCHAR(200);

ALTER TABLE "card_transactions"
  ADD CONSTRAINT "card_transactions_pkey" PRIMARY KEY ("id");

DROP SEQUENCE IF EXISTS "card_transactions_id_seq";

ALTER TABLE "counselor_classes"
  DROP CONSTRAINT IF EXISTS "counselor_classes_pkey",
  ALTER COLUMN "id" DROP DEFAULT,
  ALTER COLUMN "id" TYPE VARCHAR(200),
  ALTER COLUMN "is_active" DROP NOT NULL,
  ALTER COLUMN "is_active" SET DEFAULT 'true',
  ALTER COLUMN "is_active" TYPE VARCHAR(2);

ALTER TABLE "counselor_classes"
  ADD CONSTRAINT "counselor_classes_pkey" PRIMARY KEY ("id");

DROP SEQUENCE IF EXISTS "counselor_classes_id_seq";

ALTER TABLE "llm_model_configs"
  ADD COLUMN IF NOT EXISTS "chat_model_id" VARCHAR(128),
  ADD COLUMN IF NOT EXISTS "chat_prompt" TEXT;

ALTER TABLE "students"
  ADD COLUMN IF NOT EXISTS "jg" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "mz" VARCHAR(255);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'students'
      AND column_name = 'status'
      AND udt_name = 'StudentStatus'
  ) THEN
    ALTER TABLE "students"
      ALTER COLUMN "status" TYPE VARCHAR(10) USING "status"::text;
  END IF;
END $$;

DROP TYPE IF EXISTS "StudentStatus";

-- Chat persistence tables.
CREATE TABLE IF NOT EXISTS "chat_sessions" (
  "id" BIGSERIAL NOT NULL,
  "user_id" TEXT NOT NULL,
  "archived_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "chat_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "chat_messages" (
  "id" BIGSERIAL NOT NULL,
  "session_id" BIGINT NOT NULL,
  "ui_message_id" VARCHAR(80),
  "role" "ChatMessageRole" NOT NULL,
  "content" TEXT,
  "parts" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "chat_publishes" (
  "id" BIGSERIAL NOT NULL,
  "slug" VARCHAR(64) NOT NULL,
  "name" VARCHAR(128) NOT NULL,
  "status" "ChatPublishStatus" NOT NULL DEFAULT 'DISABLED',
  "scopes" JSONB NOT NULL,
  "secret_hash" VARCHAR(128) NOT NULL,
  "config_snapshot" JSONB,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "chat_publishes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "chat_external_sessions" (
  "id" BIGSERIAL NOT NULL,
  "publish_id" BIGINT NOT NULL,
  "external_user_id" VARCHAR(128),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "chat_external_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "chat_external_messages" (
  "id" BIGSERIAL NOT NULL,
  "session_id" BIGINT NOT NULL,
  "role" "ChatMessageRole" NOT NULL,
  "content" TEXT,
  "parts" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "chat_external_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "idx_chat_sessions_user_active_time"
  ON "chat_sessions" ("user_id", "archived_at", "updated_at");
CREATE INDEX IF NOT EXISTS "idx_chat_messages_session_time"
  ON "chat_messages" ("session_id", "created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "uk_chat_messages_session_ui_message"
  ON "chat_messages" ("session_id", "ui_message_id");
CREATE UNIQUE INDEX IF NOT EXISTS "chat_publishes_slug_key"
  ON "chat_publishes" ("slug");
CREATE INDEX IF NOT EXISTS "idx_chat_publishes_status_time"
  ON "chat_publishes" ("status", "created_at");
CREATE INDEX IF NOT EXISTS "idx_chat_external_sessions_publish_time"
  ON "chat_external_sessions" ("publish_id", "created_at");
CREATE INDEX IF NOT EXISTS "idx_chat_external_messages_session_time"
  ON "chat_external_messages" ("session_id", "created_at");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'api_access_tokens_user_id_fkey'
  ) THEN
    ALTER TABLE "api_access_tokens"
      ADD CONSTRAINT "api_access_tokens_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "user"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chat_sessions_user_id_fkey'
  ) THEN
    ALTER TABLE "chat_sessions"
      ADD CONSTRAINT "chat_sessions_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "user"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chat_messages_session_id_fkey'
  ) THEN
    ALTER TABLE "chat_messages"
      ADD CONSTRAINT "chat_messages_session_id_fkey"
      FOREIGN KEY ("session_id") REFERENCES "chat_sessions"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chat_publishes_created_by_fkey'
  ) THEN
    ALTER TABLE "chat_publishes"
      ADD CONSTRAINT "chat_publishes_created_by_fkey"
      FOREIGN KEY ("created_by") REFERENCES "user"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chat_external_sessions_publish_id_fkey'
  ) THEN
    ALTER TABLE "chat_external_sessions"
      ADD CONSTRAINT "chat_external_sessions_publish_id_fkey"
      FOREIGN KEY ("publish_id") REFERENCES "chat_publishes"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chat_external_messages_session_id_fkey'
  ) THEN
    ALTER TABLE "chat_external_messages"
      ADD CONSTRAINT "chat_external_messages_session_id_fkey"
      FOREIGN KEY ("session_id") REFERENCES "chat_external_sessions"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
