ALTER TABLE "LeadPreference" ADD COLUMN "places" TEXT NOT NULL DEFAULT '["Montreal","Quebec"]';
ALTER TABLE "LeadPreference" ADD COLUMN "skipTerms" TEXT NOT NULL DEFAULT '["product marketing","product designer","project manager","product owner","agency","crypto"]';
ALTER TABLE "LeadPreference" ADD COLUMN "autoDisqualify" BOOLEAN NOT NULL DEFAULT false;

UPDATE "LeadPreference"
SET
  "roleTitles" = '["Senior","Staff","Principal","Lead","Group PM","Head of Product","Director of Product"]',
  "remoteOnly" = true,
  "places" = '["Montreal","Quebec"]',
  "skipTerms" = '["product marketing","product designer","project manager","product owner","agency","crypto"]',
  "autoDisqualify" = false,
  "employeesMin" = NULL,
  "employeesMax" = NULL
WHERE "id" = 1;
