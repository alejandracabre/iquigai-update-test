-- People: one person can be linked to many cards. The old Contact table is
-- kept as it is. Every contact is copied to a Person with the same id, and
-- every contact on a card gets one PersonLink to that card.

-- CreateTable
CREATE TABLE "Person" (
    "id" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "title" TEXT,
    "company" TEXT,
    "email" TEXT,
    "linkedinUrl" TEXT,
    "relationship" TEXT NOT NULL DEFAULT 'other',
    "status" TEXT NOT NULL DEFAULT 'Not contacted',
    "notes" TEXT,
    "tags" TEXT NOT NULL DEFAULT '[]',
    "connectedOn" TIMESTAMP(3),
    "nextStep" TEXT,
    "nextStepDate" TIMESTAMP(3),
    "source" TEXT NOT NULL DEFAULT 'manual',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Person_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonLink" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "role" TEXT,
    "outreachAt" TIMESTAMP(3),
    "outreachFormat" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonLink_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Touch" ADD COLUMN "personId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Person_linkedinUrl_key" ON "Person"("linkedinUrl");
CREATE INDEX "Person_email_idx" ON "Person"("email");
CREATE UNIQUE INDEX "PersonLink_personId_recordId_key" ON "PersonLink"("personId", "recordId");
CREATE INDEX "PersonLink_recordId_idx" ON "PersonLink"("recordId");
CREATE INDEX "Touch_personId_idx" ON "Touch"("personId");

-- AddForeignKey
ALTER TABLE "Touch" ADD CONSTRAINT "Touch_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PersonLink" ADD CONSTRAINT "PersonLink_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PersonLink" ADD CONSTRAINT "PersonLink_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "Record"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Copy every contact to a person, keeping the id.
INSERT INTO "Person" ("id", "firstName", "lastName", "title", "company", "email", "linkedinUrl", "relationship", "status", "notes", "tags", "connectedOn", "source", "createdAt", "updatedAt")
SELECT
    c."id",
    c."firstName",
    c."lastName",
    COALESCE(NULLIF(c."position", ''), NULLIF(c."role", '')),
    c."company",
    c."email",
    c."linkedinUrl",
    CASE
        WHEN c."isRecruiter" OR (COALESCE(c."position", '') || ' ' || COALESCE(c."role", '')) ~* '(recruit|talent)' THEN 'recruiter'
        ELSE 'other'
    END,
    CASE
        WHEN lower(COALESCE(c."connectionStatus", '')) IN ('requested', 'invite sent') THEN 'Invite sent'
        WHEN lower(COALESCE(c."connectionStatus", '')) IN ('connected', 'accepted') THEN 'Connected'
        WHEN lower(COALESCE(c."connectionStatus", '')) = 'replied' THEN 'Replied'
        WHEN lower(COALESCE(c."connectionStatus", '')) = 'no answer' THEN 'No answer'
        WHEN c."sentAt" IS NOT NULL THEN 'Invite sent'
        ELSE 'Not contacted'
    END,
    c."notes",
    c."tags",
    c."connectedOn",
    'contact',
    COALESCE(c."sentAt", c."connectedOn", CURRENT_TIMESTAMP),
    CURRENT_TIMESTAMP
FROM "Contact" c;

-- Link each contact to its card, with the outreach it had.
INSERT INTO "PersonLink" ("id", "personId", "recordId", "role", "outreachAt", "outreachFormat", "createdAt")
SELECT
    'pl_' || c."id",
    c."id",
    c."recordId",
    NULLIF(c."role", ''),
    c."sentAt",
    c."format",
    COALESCE(c."sentAt", CURRENT_TIMESTAMP)
FROM "Contact" c
WHERE c."recordId" IS NOT NULL;
