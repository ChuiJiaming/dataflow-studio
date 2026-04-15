CREATE TABLE "api_access_tokens" (
  "id" BIGSERIAL NOT NULL,
  "user_id" TEXT NOT NULL,
  "created_by" VARCHAR(64) NOT NULL,
  "label" VARCHAR(64) NOT NULL,
  "token_prefix" VARCHAR(32) NOT NULL,
  "token_hash" VARCHAR(128) NOT NULL,
  "scopes" JSONB NOT NULL,
  "last_used_at" TIMESTAMP(3),
  "last_used_ip" VARCHAR(64),
  "last_used_user_agent" VARCHAR(255),
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "api_access_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uk_api_access_tokens_hash" ON "api_access_tokens"("token_hash");
CREATE INDEX "idx_api_access_tokens_user_time" ON "api_access_tokens"("user_id", "created_at");
CREATE INDEX "idx_api_access_tokens_revoked_at" ON "api_access_tokens"("revoked_at");

ALTER TABLE "api_access_tokens"
ADD CONSTRAINT "api_access_tokens_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "user"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
