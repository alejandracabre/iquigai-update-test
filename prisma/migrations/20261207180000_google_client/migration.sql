-- CreateTable
CREATE TABLE "GoogleClient" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "clientId" TEXT NOT NULL,
    "clientSecret" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleClient_pkey" PRIMARY KEY ("id")
);
