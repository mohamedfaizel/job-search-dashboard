-- CreateEnum
CREATE TYPE "OutreachPurpose" AS ENUM ('HIRING_MANAGER_INTRO', 'RECRUITER_INTRO', 'LINKEDIN_CONNECT', 'LINKEDIN_MESSAGE', 'REFERRAL_REQUEST', 'APPLICATION_FOLLOW_UP', 'INTERVIEW_THANK_YOU');

-- CreateEnum
CREATE TYPE "OutreachChannel" AS ENUM ('EMAIL', 'LINKEDIN', 'OTHER');

-- CreateEnum
CREATE TYPE "OutreachStatus" AS ENUM ('DRAFTED', 'READY', 'SENT', 'FOLLOW_UP_DUE', 'FOLLOW_UP_SENT', 'REPLIED', 'NO_RESPONSE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OutreachOrigin" AS ENUM ('TEMPLATE', 'AI', 'USER');

-- CreateEnum
CREATE TYPE "OutreachEventType" AS ENUM ('CREATED', 'REVISED', 'READY', 'SENT', 'FOLLOW_UP_SET', 'FOLLOW_UP_DUE', 'FOLLOW_UP_SENT', 'REPLIED', 'REPLY_HINT', 'NO_RESPONSE_HINT', 'NO_RESPONSE', 'CANCELLED', 'REOPENED', 'UNDONE');

-- AlterTable
ALTER TABLE "AppSetting" ADD COLUMN     "outreachRollout" "PeopleRollout" NOT NULL DEFAULT 'ADMINS';

-- AlterTable
ALTER TABLE "ContactJob" ADD COLUMN     "roleKindByUser" "ContactRoleKind";

-- CreateTable
CREATE TABLE "OutreachThread" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "contactId" INTEGER NOT NULL,
    "jobId" TEXT NOT NULL,
    "purpose" "OutreachPurpose" NOT NULL,
    "channel" "OutreachChannel" NOT NULL,
    "status" "OutreachStatus" NOT NULL DEFAULT 'DRAFTED',
    "language" TEXT NOT NULL,
    "relationNote" TEXT,
    "followUpAt" TIMESTAMP(3),
    "followUpCount" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "repliedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OutreachThread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutreachMessage" (
    "id" SERIAL NOT NULL,
    "threadId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "step" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "subject" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL,
    "sourceLine" TEXT NOT NULL,
    "origin" "OutreachOrigin" NOT NULL,
    "removed" JSONB NOT NULL DEFAULT '[]',
    "aiProvider" "AiProvider",
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutreachMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutreachEvent" (
    "id" SERIAL NOT NULL,
    "threadId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "type" "OutreachEventType" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "dedupeKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutreachEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OutreachThread_userId_jobId_idx" ON "OutreachThread"("userId", "jobId");

-- CreateIndex
CREATE INDEX "OutreachThread_contactId_idx" ON "OutreachThread"("contactId");

-- CreateIndex
CREATE INDEX "OutreachThread_status_followUpAt_idx" ON "OutreachThread"("status", "followUpAt");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachThread_userId_contactId_jobId_purpose_key" ON "OutreachThread"("userId", "contactId", "jobId", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachThread_id_userId_key" ON "OutreachThread"("id", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachMessage_threadId_step_revision_key" ON "OutreachMessage"("threadId", "step", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachEvent_dedupeKey_key" ON "OutreachEvent"("dedupeKey");

-- CreateIndex
CREATE INDEX "OutreachEvent_threadId_at_idx" ON "OutreachEvent"("threadId", "at");

-- AddForeignKey
ALTER TABLE "OutreachThread" ADD CONSTRAINT "OutreachThread_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachThread" ADD CONSTRAINT "OutreachThread_contactId_userId_fkey" FOREIGN KEY ("contactId", "userId") REFERENCES "Contact"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachThread" ADD CONSTRAINT "OutreachThread_contactId_jobId_fkey" FOREIGN KEY ("contactId", "jobId") REFERENCES "ContactJob"("contactId", "jobId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachMessage" ADD CONSTRAINT "OutreachMessage_threadId_userId_fkey" FOREIGN KEY ("threadId", "userId") REFERENCES "OutreachThread"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachEvent" ADD CONSTRAINT "OutreachEvent_threadId_userId_fkey" FOREIGN KEY ("threadId", "userId") REFERENCES "OutreachThread"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: every "I sent it" from Phase 1 becomes one sent thread, so the history keeps it.
-- No follow-up date, so nobody gets a surprise reminder. ContactJob.sentAt stays for one release.
INSERT INTO "OutreachThread" ("userId", "contactId", "jobId", "purpose", "channel", "status", "language", "sentAt", "createdAt", "updatedAt")
SELECT cj."userId", cj."contactId", cj."jobId",
  CASE WHEN cj."roleKind" IN ('RECRUITER', 'HR') THEN 'RECRUITER_INTRO'::"OutreachPurpose" ELSE 'HIRING_MANAGER_INTRO'::"OutreachPurpose" END,
  CASE WHEN c."email" IS NOT NULL THEN 'EMAIL'::"OutreachChannel" ELSE 'OTHER'::"OutreachChannel" END,
  'SENT'::"OutreachStatus",
  CASE WHEN j."language" = 'de' THEN 'de' ELSE 'en' END,
  cj."sentAt", cj."sentAt", CURRENT_TIMESTAMP
FROM "ContactJob" cj
JOIN "Contact" c ON c."id" = cj."contactId"
JOIN "Job" j ON j."id" = cj."jobId"
WHERE cj."sentAt" IS NOT NULL;

INSERT INTO "OutreachEvent" ("threadId", "userId", "type", "at", "data")
SELECT t."id", t."userId", 'SENT'::"OutreachEventType", t."sentAt", '{"backfilled":true}'::jsonb
FROM "OutreachThread" t;
