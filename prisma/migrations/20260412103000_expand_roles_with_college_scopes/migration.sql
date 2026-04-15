-- Add new role enum values.
DO $$
BEGIN
  ALTER TYPE "RoleCode" ADD VALUE IF NOT EXISTS 'SCHOOL_ADMIN';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TYPE "RoleCode" ADD VALUE IF NOT EXISTS 'COLLEGE_ADMIN';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Create college scope binding table for users.
CREATE TABLE "user_college_scopes" (
  "id" BIGSERIAL NOT NULL,
  "user_id" TEXT NOT NULL,
  "college_code" VARCHAR(32) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "user_college_scopes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uk_user_college_scope" ON "user_college_scopes"("user_id", "college_code");
CREATE INDEX "idx_user_college_scopes_user" ON "user_college_scopes"("user_id");
CREATE INDEX "idx_user_college_scopes_college" ON "user_college_scopes"("college_code");

ALTER TABLE "user_college_scopes"
  ADD CONSTRAINT "user_college_scopes_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- NOTE:
-- Data backfill that uses the newly added enum values is executed in the
-- next migration to satisfy PostgreSQL's enum transaction constraints.
