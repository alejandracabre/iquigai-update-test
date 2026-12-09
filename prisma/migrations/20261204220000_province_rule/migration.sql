ALTER TABLE "LeadPreference" ADD COLUMN "hireProvince" TEXT NOT NULL DEFAULT 'Quebec';
ALTER TABLE "LeadPreference" ADD COLUMN "provinceRule" BOOLEAN NOT NULL DEFAULT true;
