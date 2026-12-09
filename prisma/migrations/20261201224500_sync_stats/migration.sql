ALTER TABLE "SyncState" ADD COLUMN "lastGmailRead" INTEGER,
ADD COLUMN "lastGmailCreated" INTEGER,
ADD COLUMN "lastGmailError" TEXT,
ADD COLUMN "lastCalendarAdded" INTEGER,
ADD COLUMN "lastCalendarError" TEXT;
