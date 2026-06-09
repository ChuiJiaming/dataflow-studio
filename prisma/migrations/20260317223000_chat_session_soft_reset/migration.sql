-- Soft reset chat sessions: preserve historical sessions/messages and rotate active session.
-- Compatible with environments where chat tables were introduced later.
DO $$
BEGIN
  IF to_regclass('public.chat_sessions') IS NULL THEN
    RAISE NOTICE 'chat_sessions does not exist, skip chat_session_soft_reset migration.';
    RETURN;
  END IF;

  ALTER TABLE "chat_sessions"
    ADD COLUMN IF NOT EXISTS "archived_at" TIMESTAMP(3);

  DROP INDEX IF EXISTS "uk_chat_sessions_user";

  CREATE INDEX IF NOT EXISTS "idx_chat_sessions_user_active_time"
    ON "chat_sessions" ("user_id", "archived_at", "updated_at");
END $$;
