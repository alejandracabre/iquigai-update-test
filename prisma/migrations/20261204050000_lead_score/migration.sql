ALTER TABLE "Record" ADD COLUMN "leadScore" INTEGER;
ALTER TABLE "Record" ADD COLUMN "leadVerdict" TEXT;
ALTER TABLE "Record" ADD COLUMN "leadReasons" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Record" ADD COLUMN "leadConfidence" TEXT;

ALTER TABLE "Suggestion" ADD COLUMN "leadScore" INTEGER;
ALTER TABLE "Suggestion" ADD COLUMN "leadVerdict" TEXT;
ALTER TABLE "Suggestion" ADD COLUMN "leadReasons" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Suggestion" ADD COLUMN "leadConfidence" TEXT;
