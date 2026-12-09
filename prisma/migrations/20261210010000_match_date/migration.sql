-- When the card was last matched against the Master CV. Empty for older matches.
ALTER TABLE "Record" ADD COLUMN "matchedAt" TIMESTAMP(3);
