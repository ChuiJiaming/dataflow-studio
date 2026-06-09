DO $$
BEGIN
  ALTER TYPE "RunAiReportStatus" ADD VALUE 'CANCELED';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
