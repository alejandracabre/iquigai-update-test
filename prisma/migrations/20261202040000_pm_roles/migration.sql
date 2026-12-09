ALTER TABLE "Record" ADD COLUMN "careersUrl" TEXT;
ALTER TABLE "Record" ADD COLUMN "jobBoard" TEXT;
ALTER TABLE "Record" ADD COLUMN "jobBoardSlug" TEXT;
ALTER TABLE "Record" ADD COLUMN "jobBoardGuessed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Record" ADD COLUMN "openPmRoles" INTEGER;
ALTER TABLE "Record" ADD COLUMN "rolesCheckedAt" TIMESTAMP(3);

CREATE TABLE "JobDescription" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "location" TEXT,
    "remote" TEXT,
    "url" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "postedAt" TIMESTAMP(3),
    "rawText" TEXT NOT NULL DEFAULT '',
    "guessed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "JobDescription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RoleAlert" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenAt" TIMESTAMP(3),

    CONSTRAINT "RoleAlert_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "JobDescription_recordId_url_key" ON "JobDescription"("recordId", "url");
CREATE UNIQUE INDEX "RoleAlert_recordId_url_key" ON "RoleAlert"("recordId", "url");

ALTER TABLE "JobDescription" ADD CONSTRAINT "JobDescription_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "Record"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoleAlert" ADD CONSTRAINT "RoleAlert_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "Record"("id") ON DELETE CASCADE ON UPDATE CASCADE;
