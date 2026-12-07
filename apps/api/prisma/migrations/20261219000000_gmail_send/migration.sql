-- CreateEnum
CREATE TYPE "GmailSendStatus" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'UNKNOWN', 'FAILED');

-- AlterTable
ALTER TABLE "AppSetting" ADD COLUMN     "gmailSendRollout" "PeopleRollout" NOT NULL DEFAULT 'OFF';

-- AlterTable
ALTER TABLE "GmailAccount" ADD COLUMN     "sendGrantedAt" TIMESTAMP(3),
ADD COLUMN     "sendToken" TEXT;

-- CreateTable
CREATE TABLE "OutreachSendAttempt" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "threadId" INTEGER NOT NULL,
    "messageId" INTEGER NOT NULL,
    "accountId" INTEGER NOT NULL,
    "toAddress" TEXT NOT NULL,
    "textHash" TEXT NOT NULL,
    "mailId" TEXT NOT NULL,
    "status" "GmailSendStatus" NOT NULL DEFAULT 'QUEUED',
    "gmailId" TEXT,
    "errorCode" TEXT,
    "tries" INTEGER NOT NULL DEFAULT 1,
    "approvedAt" TIMESTAMP(3) NOT NULL,
    "sendingAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OutreachSendAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OutreachSendAttempt_messageId_key" ON "OutreachSendAttempt"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachSendAttempt_mailId_key" ON "OutreachSendAttempt"("mailId");

-- CreateIndex
CREATE INDEX "OutreachSendAttempt_userId_sendingAt_idx" ON "OutreachSendAttempt"("userId", "sendingAt");

-- CreateIndex
CREATE INDEX "OutreachSendAttempt_threadId_idx" ON "OutreachSendAttempt"("threadId");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachSendAttempt_messageId_userId_key" ON "OutreachSendAttempt"("messageId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "OutreachMessage_id_userId_key" ON "OutreachMessage"("id", "userId");

-- AddForeignKey
ALTER TABLE "OutreachSendAttempt" ADD CONSTRAINT "OutreachSendAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachSendAttempt" ADD CONSTRAINT "OutreachSendAttempt_threadId_userId_fkey" FOREIGN KEY ("threadId", "userId") REFERENCES "OutreachThread"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachSendAttempt" ADD CONSTRAINT "OutreachSendAttempt_messageId_userId_fkey" FOREIGN KEY ("messageId", "userId") REFERENCES "OutreachMessage"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachSendAttempt" ADD CONSTRAINT "OutreachSendAttempt_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "GmailAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

