ALTER TABLE "Record" ADD COLUMN "demo" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "PipelineSetting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "jobName" TEXT NOT NULL DEFAULT 'Job search',
    "fractionalName" TEXT NOT NULL DEFAULT 'Freelance & consulting',
    "secondEnabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "PipelineSetting_pkey" PRIMARY KEY ("id")
);
