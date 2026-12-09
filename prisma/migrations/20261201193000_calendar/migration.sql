ALTER TABLE "InterviewRound" ADD COLUMN "calendarEventId" TEXT;
ALTER TABLE "NotificationSetting" ADD COLUMN "followUpCalendar" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "SyncState" ADD COLUMN "lastCalendarSyncAt" TIMESTAMP(3);
ALTER TABLE "SyncState" ADD COLUMN "followUpCalendarId" TEXT;

CREATE TABLE "CalendarFollowUp" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "basisKey" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    CONSTRAINT "CalendarFollowUp_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CalendarFollowUp_recordId_ruleId_basisKey_key" ON "CalendarFollowUp"("recordId", "ruleId", "basisKey");
