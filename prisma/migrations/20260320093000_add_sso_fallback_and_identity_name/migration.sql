-- AlterTable
ALTER TABLE "sso_auth_configs"
ADD COLUMN "fallback_email_domain" VARCHAR(128) DEFAULT 'sso.local',
ADD COLUMN "identity_name_path" VARCHAR(255);

UPDATE "sso_auth_configs"
SET "fallback_email_domain" = 'sso.local'
WHERE "fallback_email_domain" IS NULL;

-- AlterTable
ALTER TABLE "cas_user_profiles"
ADD COLUMN "identity_name" VARCHAR(128);
