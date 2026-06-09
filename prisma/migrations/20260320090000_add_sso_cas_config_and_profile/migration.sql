-- CreateTable
CREATE TABLE "sso_auth_configs" (
    "id" BIGSERIAL NOT NULL,
    "singleton_key" VARCHAR(16) NOT NULL DEFAULT 'default',
    "sso_enabled" BOOLEAN NOT NULL DEFAULT false,
    "cas_base_url" VARCHAR(512),
    "cas_validate_url" VARCHAR(512),
    "cas_redirect_uri" VARCHAR(512),
    "cas_callback_path" VARCHAR(255) DEFAULT '/cas/callback',
    "cas_logout_url" VARCHAR(512),
    "cas_logout_service_url" VARCHAR(512),
    "profile_path" VARCHAR(255),
    "stable_id_paths" JSONB,
    "name_paths" JSONB,
    "email_paths" JSONB,
    "image_paths" JSONB,
    "department_code_path" VARCHAR(255),
    "department_name_path" VARCHAR(255),
    "identity_type_path" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sso_auth_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cas_user_profiles" (
    "id" BIGSERIAL NOT NULL,
    "user_id" TEXT NOT NULL,
    "stable_id" VARCHAR(128) NOT NULL,
    "department_code" VARCHAR(128),
    "department_name" VARCHAR(255),
    "identity_type" VARCHAR(128),
    "raw_attributes" JSONB,
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cas_user_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uk_sso_auth_config_singleton" ON "sso_auth_configs"("singleton_key");

-- CreateIndex
CREATE UNIQUE INDEX "cas_user_profiles_user_id_key" ON "cas_user_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "cas_user_profiles_stable_id_key" ON "cas_user_profiles"("stable_id");

-- CreateIndex
CREATE UNIQUE INDEX "uk_account_provider_account" ON "account"("providerId", "accountId");

-- AddForeignKey
ALTER TABLE "cas_user_profiles"
ADD CONSTRAINT "cas_user_profiles_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
