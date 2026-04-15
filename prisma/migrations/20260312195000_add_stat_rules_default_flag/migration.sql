ALTER TABLE "stat_rules"
ADD COLUMN IF NOT EXISTS "is_default" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "idx_stat_rules_default"
ON "stat_rules" ("is_default");

CREATE UNIQUE INDEX IF NOT EXISTS "uk_stat_rules_single_default"
ON "stat_rules" ("is_default")
WHERE "is_default" = true;

WITH candidate AS (
  SELECT id
  FROM "stat_rules"
  WHERE status = 'ACTIVE'
  ORDER BY
    CASE
      WHEN name = '默认识别规则V1' THEN 0
      ELSE 1
    END,
    created_at ASC,
    id ASC
  LIMIT 1
)
UPDATE "stat_rules" AS sr
SET "is_default" = true
FROM candidate
WHERE sr.id = candidate.id
  AND NOT EXISTS (
    SELECT 1
    FROM "stat_rules"
    WHERE "is_default" = true
  );
