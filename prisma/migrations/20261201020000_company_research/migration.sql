-- AlterTable
ALTER TABLE "Record" ADD COLUMN     "companyLinkedin" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "employees" TEXT,
ADD COLUMN     "fundingAmount" TEXT,
ADD COLUMN     "fundingDate" TIMESTAMP(3),
ADD COLUMN     "fundingRound" TEXT,
ADD COLUMN     "hq" TEXT,
ADD COLUMN     "investors" TEXT,
ADD COLUMN     "matchRate" INTEGER,
ADD COLUMN     "pitch" TEXT,
ADD COLUMN     "pmCount" TEXT,
ADD COLUMN     "researchSource" TEXT,
ADD COLUMN     "website" TEXT;

-- Backfill research source for rows that came from the two imported sheets.
-- Seed cards are named [test] and stay unset. Fractional leads stay unset.
UPDATE "Record"
SET "researchSource" = 'applications sheet'
WHERE "pipeline" = 'job'
  AND "name" NOT LIKE '[test]%';

UPDATE "Record"
SET "researchSource" = 'outreach sheet',
    "website" = COALESCE("website", "link")
WHERE "pipeline" = 'network'
  AND "name" NOT LIKE '[test]%';
