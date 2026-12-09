-- CreateTable
CREATE TABLE "ProcessStep" (
    "id" TEXT NOT NULL,
    "pipeline" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "furthest" TEXT NOT NULL DEFAULT '',
    "interview" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ProcessStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JourneyStep" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "templateId" TEXT,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "furthest" TEXT NOT NULL DEFAULT '',
    "interview" BOOLEAN NOT NULL DEFAULT false,
    "custom" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'open',
    "doneAt" TIMESTAMP(3),
    "plannedAt" TIMESTAMP(3),
    "note" TEXT,
    "interviewer" TEXT,
    "questions" TEXT,
    "prep" TEXT,
    "roundId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JourneyStep_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProcessStep_pipeline_position_key" ON "ProcessStep"("pipeline", "position");

-- CreateIndex
CREATE INDEX "JourneyStep_recordId_position_idx" ON "JourneyStep"("recordId", "position");

-- AddForeignKey
ALTER TABLE "JourneyStep" ADD CONSTRAINT "JourneyStep_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "Record"("id") ON DELETE CASCADE ON UPDATE CASCADE;
