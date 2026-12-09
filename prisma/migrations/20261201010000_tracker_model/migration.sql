-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "connectionStatus" TEXT,
ADD COLUMN     "format" TEXT,
ADD COLUMN     "role" TEXT,
ADD COLUMN     "sentAt" TIMESTAMP(3),
ALTER COLUMN "linkedinUrl" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Record" ADD COLUMN     "hiringManager" TEXT,
ADD COLUMN     "jobPostUrl" TEXT,
ADD COLUMN     "liveOpportunity" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "origin" TEXT;

-- CreateTable
CREATE TABLE "InterviewRound" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "date" TIMESTAMP(3),
    "interviewer" TEXT,
    "status" TEXT NOT NULL,
    "questionsAsked" TEXT,
    "keywords" TEXT,
    "lookingFor" TEXT,
    "myQuestions" TEXT,
    "bestProject" TEXT,
    "secondProject" TEXT,
    "notes" TEXT,

    CONSTRAINT "InterviewRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "recordId" TEXT,
    "date" TIMESTAMP(3),
    "action" TEXT NOT NULL,
    "docUrl" TEXT,
    "status" TEXT NOT NULL,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Offer" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "baseSalary" DOUBLE PRECISION,
    "bonus" DOUBLE PRECISION,
    "signingBonus" DOUBLE PRECISION,
    "stocks" DOUBLE PRECISION,
    "options" DOUBLE PRECISION,
    "insuranceValue" DOUBLE PRECISION,
    "savingsBenefit" DOUBLE PRECISION,
    "unemploymentBenefit" DOUBLE PRECISION,
    "currency" TEXT NOT NULL DEFAULT 'CAD',
    "perks" TEXT,
    "notes" TEXT,

    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Story" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "company" TEXT,
    "situation" TEXT,
    "task" TEXT,
    "action" TEXT,
    "result" TEXT,
    "skills" TEXT NOT NULL DEFAULT '[]',
    "impact" INTEGER,

    CONSTRAINT "Story_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Question" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "storyId" TEXT,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InterviewRound_recordId_number_key" ON "InterviewRound"("recordId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Offer_recordId_key" ON "Offer"("recordId");

-- AddForeignKey
ALTER TABLE "InterviewRound" ADD CONSTRAINT "InterviewRound_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "Record"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "Record"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "Record"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE SET NULL ON UPDATE CASCADE;
