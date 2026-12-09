CREATE TABLE "MergeLog" (
    "id" TEXT NOT NULL,
    "keepId" TEXT NOT NULL,
    "dropId" TEXT NOT NULL,
    "keepName" TEXT NOT NULL,
    "dropName" TEXT NOT NULL,
    "snapshot" TEXT NOT NULL,
    "undoneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MergeLog_pkey" PRIMARY KEY ("id")
);
