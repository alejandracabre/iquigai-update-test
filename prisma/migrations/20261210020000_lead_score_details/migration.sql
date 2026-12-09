-- Lead score details: when and by whom a card was scored, the pipeline it was
-- scored in, open questions, answers saved as facts, and the previous score
-- for Undo in the app.
ALTER TABLE "Record" ADD COLUMN "leadScoredAt" TIMESTAMP(3);
ALTER TABLE "Record" ADD COLUMN "leadScoredBy" TEXT;
ALTER TABLE "Record" ADD COLUMN "leadScorePipeline" TEXT;
ALTER TABLE "Record" ADD COLUMN "leadQuestions" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Record" ADD COLUMN "leadAnswers" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Record" ADD COLUMN "leadPrevious" TEXT;

-- Cards scored before this change show "scored earlier".
UPDATE "Record" SET "leadScoredBy" = 'earlier' WHERE "leadScore" IS NOT NULL AND "leadScoredBy" IS NULL;
