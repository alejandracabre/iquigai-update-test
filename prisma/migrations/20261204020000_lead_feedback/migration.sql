ALTER TABLE "Record" ADD COLUMN "disqualifiedAt" TIMESTAMP(3);

CREATE TABLE "LeadFeedback" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "pipeline" TEXT NOT NULL,
    "verdict" TEXT NOT NULL,
    "reasons" TEXT NOT NULL DEFAULT '[]',
    "note" TEXT,
    "source" TEXT NOT NULL,
    "snapshot" TEXT NOT NULL,
    "agentGuess" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadFeedback_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LeadFeedback_recordId_createdAt_idx" ON "LeadFeedback"("recordId", "createdAt");
CREATE INDEX "LeadFeedback_pipeline_createdAt_idx" ON "LeadFeedback"("pipeline", "createdAt");

ALTER TABLE "LeadFeedback" ADD CONSTRAINT "LeadFeedback_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "Record"("id") ON DELETE CASCADE ON UPDATE CASCADE;
