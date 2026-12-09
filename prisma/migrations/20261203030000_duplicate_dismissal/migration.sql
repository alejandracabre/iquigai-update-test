CREATE TABLE "DuplicateDismissal" (
    "id" TEXT NOT NULL,
    "leftId" TEXT NOT NULL,
    "rightId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DuplicateDismissal_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DuplicateDismissal_leftId_rightId_key" ON "DuplicateDismissal"("leftId", "rightId");
