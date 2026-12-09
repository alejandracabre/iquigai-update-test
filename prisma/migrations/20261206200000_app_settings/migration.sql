-- CreateTable
CREATE TABLE "AppSetting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "crmName" TEXT NOT NULL DEFAULT '',
    "ownerName" TEXT NOT NULL DEFAULT '',
    "ownerSiteUrl" TEXT,

    CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("id")
);
