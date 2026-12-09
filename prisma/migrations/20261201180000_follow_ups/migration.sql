-- AlterTable
ALTER TABLE "Record" ADD COLUMN "stageEnteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "Record" SET "stageEnteredAt" = COALESCE("firstContactDate", "createdAt");
UPDATE "Record" SET "stageEnteredAt" = "createdAt" WHERE "stage" <> 'Applied';

ALTER TABLE "Touch" ADD COLUMN "direction" TEXT NOT NULL DEFAULT 'out';
UPDATE "Touch"
SET "direction" = 'in'
WHERE "channel" = 'meeting'
   OR "summary" ILIKE '%interview%'
   OR "summary" ILIKE '%reject%'
   OR "summary" ILIKE '%they replied%'
   OR "summary" ILIKE '%replied%';

-- CreateTable
CREATE TABLE "FollowUpRule" (
    "id" TEXT NOT NULL,
    "pipeline" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "step" TEXT,
    "basedOn" TEXT NOT NULL,
    "days" INTEGER NOT NULL,
    "message" TEXT NOT NULL,
    "guard" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "FollowUpRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FollowUpDismissal" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "basisKey" TEXT NOT NULL,
    "doneAt" TIMESTAMP(3),
    "snoozeUntil" TIMESTAMP(3),

    CONSTRAINT "FollowUpDismissal_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NotificationSetting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "morningDigest" BOOLEAN NOT NULL DEFAULT true,
    "interviewAlerts" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "NotificationSetting_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FollowUpDismissal_recordId_ruleId_basisKey_key" ON "FollowUpDismissal"("recordId", "ruleId", "basisKey");
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- AddForeignKey
ALTER TABLE "FollowUpDismissal" ADD CONSTRAINT "FollowUpDismissal_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "Record"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FollowUpDismissal" ADD CONSTRAINT "FollowUpDismissal_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "FollowUpRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "NotificationSetting" ("id", "morningDigest", "interviewAlerts") VALUES (1, true, true);

INSERT INTO "FollowUpRule" ("id", "pipeline", "stage", "step", "basedOn", "days", "message", "guard", "active") VALUES
('rule_job_applied', 'job', 'Applied', NULL, 'stage_entered', 10, 'No reply in 10 days', 'no_reply', true),
('rule_job_progress', 'job', 'In progress', NULL, 'last_in', 2, 'No answer for 2 days', 'no_answer', true),
('rule_job_thanks', 'job', 'In progress', NULL, 'interview', 1, 'Thank-you note', NULL, true),
('rule_job_interview', 'job', 'In progress', NULL, 'interview', 5, 'No news 5 days after the interview', 'no_reply', true),
('rule_job_offer', 'job', 'Offer', NULL, 'last_in', 2, '2 days since their message', NULL, true),
('rule_frac_contact_7', 'fractional', 'Contacted', NULL, 'last_out', 7, 'No reply in 7 days', 'no_reply', true),
('rule_frac_contact_14', 'fractional', 'Contacted', NULL, 'last_out', 14, 'Second nudge, 14 days with no reply', 'no_reply', true),
('rule_frac_progress', 'fractional', 'In progress', NULL, 'last_in', 5, '5 days since their message', 'no_answer', true),
('rule_frac_fee', 'fractional', 'In progress', 'Fee negotiation', 'last_out', 3, '3 days since my message', 'no_reply', true),
('rule_frac_later', 'fractional', 'In progress', 'Contact later', 'next_step', 0, 'Contact later', NULL, true);
