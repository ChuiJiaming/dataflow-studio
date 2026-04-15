-- Backfill role data after enum values are committed.

-- Migrate legacy AUDITOR role data to SCHOOL_ADMIN.
DO $$
DECLARE
  school_role_id BIGINT;
  auditor_role_id BIGINT;
BEGIN
  SELECT id INTO school_role_id FROM "roles" WHERE "code" = 'SCHOOL_ADMIN'::"RoleCode";
  SELECT id INTO auditor_role_id FROM "roles" WHERE "code" = 'AUDITOR'::"RoleCode";

  IF auditor_role_id IS NOT NULL THEN
    IF school_role_id IS NULL THEN
      UPDATE "roles"
      SET "code" = 'SCHOOL_ADMIN'::"RoleCode",
          "name" = '校级管理员',
          "updated_at" = NOW()
      WHERE "id" = auditor_role_id;

      SELECT id INTO school_role_id FROM "roles" WHERE "code" = 'SCHOOL_ADMIN'::"RoleCode";
    ELSE
      INSERT INTO "user_roles" ("user_id", "role_id", "created_at")
      SELECT ur."user_id", school_role_id, NOW()
      FROM "user_roles" ur
      WHERE ur."role_id" = auditor_role_id
        AND NOT EXISTS (
          SELECT 1
          FROM "user_roles" existing
          WHERE existing."user_id" = ur."user_id"
            AND existing."role_id" = school_role_id
        );

      DELETE FROM "user_roles" WHERE "role_id" = auditor_role_id;
      DELETE FROM "roles" WHERE "id" = auditor_role_id;
    END IF;
  END IF;
END $$;

-- Ensure role rows and display names are aligned.
INSERT INTO "roles" ("code", "name", "created_at", "updated_at")
SELECT 'SCHOOL_ADMIN'::"RoleCode", '校级管理员', NOW(), NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM "roles" WHERE "code" = 'SCHOOL_ADMIN'::"RoleCode"
);

INSERT INTO "roles" ("code", "name", "created_at", "updated_at")
SELECT 'COLLEGE_ADMIN'::"RoleCode", '学院管理员', NOW(), NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM "roles" WHERE "code" = 'COLLEGE_ADMIN'::"RoleCode"
);

UPDATE "roles" SET "name" = '系统管理员', "updated_at" = NOW()
WHERE "code" = 'ADMIN'::"RoleCode";

UPDATE "roles" SET "name" = '演示运营', "updated_at" = NOW()
WHERE "code" = 'FUNDING_STAFF'::"RoleCode";

UPDATE "roles" SET "name" = '校级管理员', "updated_at" = NOW()
WHERE "code" = 'SCHOOL_ADMIN'::"RoleCode";

UPDATE "roles" SET "name" = '学院管理员', "updated_at" = NOW()
WHERE "code" = 'COLLEGE_ADMIN'::"RoleCode";
