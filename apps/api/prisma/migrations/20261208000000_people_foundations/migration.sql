-- CreateEnum
CREATE TYPE "PeopleRollout" AS ENUM ('OFF', 'ADMINS', 'ALLOWLIST', 'EVERYONE');

-- CreateEnum
CREATE TYPE "ContactRoleKind" AS ENUM ('JOB_AD', 'HIRING_LEAD', 'RECRUITER', 'HR', 'LEGAL', 'OTHER');

-- CreateEnum
CREATE TYPE "ContactJobState" AS ENUM ('NEW', 'KEPT', 'NOT_RELEVANT');

-- CreateEnum
CREATE TYPE "ContactSource" AS ENUM ('JOB_AD', 'IMPRESSUM', 'TEAM_PAGE', 'CAREER_PAGE', 'USER_ADDED');

-- CreateEnum
CREATE TYPE "EmailState" AS ENUM ('PUBLISHED', 'USER_ADDED', 'MX_FOUND', 'MX_MISSING', 'BOUNCED');

-- CreateEnum
CREATE TYPE "PeopleSearchStatus" AS ENUM ('QUEUED', 'RUNNING', 'DONE', 'PARTIAL', 'FAILED');

-- AlterTable
ALTER TABLE "AppSetting" ADD COLUMN     "peopleRollout" "PeopleRollout" NOT NULL DEFAULT 'ADMINS';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "peopleAllowed" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Contact" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "companyId" INTEGER,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "title" TEXT,
    "email" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "sentAt" TIMESTAMP(3),
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactJob" (
    "contactId" INTEGER NOT NULL,
    "jobId" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "roleKind" "ContactRoleKind" NOT NULL,
    "state" "ContactJobState" NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactJob_pkey" PRIMARY KEY ("contactId","jobId")
);

-- CreateTable
CREATE TABLE "ContactEvidence" (
    "id" SERIAL NOT NULL,
    "contactId" INTEGER NOT NULL,
    "jobId" TEXT,
    "source" "ContactSource" NOT NULL,
    "url" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "quoteHash" TEXT NOT NULL,
    "quoteMatched" BOOLEAN NOT NULL DEFAULT true,
    "byAi" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactEmailCheck" (
    "id" SERIAL NOT NULL,
    "contactId" INTEGER NOT NULL,
    "state" "EmailState" NOT NULL,
    "source" "ContactSource",
    "url" TEXT NOT NULL DEFAULT '',
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactEmailCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactSuppression" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "keyHash" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactSuppression_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PeopleSearch" (
    "userId" INTEGER NOT NULL,
    "jobId" TEXT NOT NULL,
    "status" "PeopleSearchStatus" NOT NULL DEFAULT 'QUEUED',
    "pages" JSONB NOT NULL DEFAULT '[]',
    "error" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PeopleSearch_pkey" PRIMARY KEY ("userId","jobId")
);

-- CreateTable
CREATE TABLE "CompanyWebsite" (
    "userId" INTEGER NOT NULL,
    "companyId" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyWebsite_pkey" PRIMARY KEY ("userId","companyId")
);

-- CreateIndex
CREATE INDEX "Contact_userId_nameKey_idx" ON "Contact"("userId", "nameKey");

-- CreateIndex
CREATE INDEX "Contact_lastActivityAt_idx" ON "Contact"("lastActivityAt");

-- CreateIndex
CREATE UNIQUE INDEX "Contact_userId_email_key" ON "Contact"("userId", "email");

-- CreateIndex
CREATE INDEX "ContactJob_userId_jobId_idx" ON "ContactJob"("userId", "jobId");

-- CreateIndex
CREATE INDEX "ContactEvidence_contactId_idx" ON "ContactEvidence"("contactId");

-- CreateIndex
CREATE UNIQUE INDEX "ContactEvidence_contactId_source_url_quoteHash_key" ON "ContactEvidence"("contactId", "source", "url", "quoteHash");

-- CreateIndex
CREATE UNIQUE INDEX "ContactEmailCheck_contactId_state_url_key" ON "ContactEmailCheck"("contactId", "state", "url");

-- CreateIndex
CREATE UNIQUE INDEX "ContactSuppression_userId_keyHash_key" ON "ContactSuppression"("userId", "keyHash");

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactJob" ADD CONSTRAINT "ContactJob_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactJob" ADD CONSTRAINT "ContactJob_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactJob" ADD CONSTRAINT "ContactJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactEvidence" ADD CONSTRAINT "ContactEvidence_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactEvidence" ADD CONSTRAINT "ContactEvidence_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactEmailCheck" ADD CONSTRAINT "ContactEmailCheck_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactSuppression" ADD CONSTRAINT "ContactSuppression_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PeopleSearch" ADD CONSTRAINT "PeopleSearch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PeopleSearch" ADD CONSTRAINT "PeopleSearch_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyWebsite" ADD CONSTRAINT "CompanyWebsite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyWebsite" ADD CONSTRAINT "CompanyWebsite_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
