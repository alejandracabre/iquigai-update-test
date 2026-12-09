ALTER TABLE "SyncState" ADD COLUMN "lastGmailErrorAt" TIMESTAMP(3),
ADD COLUMN "lastCalendarErrorAt" TIMESTAMP(3),
ADD COLUMN "lastGoogleCheckAt" TIMESTAMP(3),
ADD COLUMN "lastGoogleCheckError" TEXT,
ADD COLUMN "lastMailCheckAt" TIMESTAMP(3),
ADD COLUMN "lastMailCheckError" TEXT,
ADD COLUMN "lastCalendarCheckAt" TIMESTAMP(3),
ADD COLUMN "lastCalendarCheckError" TEXT;
