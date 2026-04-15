-- Allow sync pipelines to omit updated_at while still satisfying NOT NULL.
ALTER TABLE "students"
  ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "counselor_classes"
  ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP;
