-- Automation round two: No reply status, follow-up Gmail drafts, offer notes, search tips.
-- Only new nullable or defaulted columns and two new tables, so it is safe on existing data.
-- AlterEnum
ALTER TYPE "ApplicationStatus" ADD VALUE 'NO_REPLY';

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "followUpDraftAt" TIMESTAMP(3),
ADD COLUMN     "followUpDraftId" TEXT;

-- AlterTable
ALTER TABLE "GmailAccount" ADD COLUMN     "draftGrantedAt" TIMESTAMP(3),
ADD COLUMN     "draftToken" TEXT;

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "autoNoReply" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "OfferNote" (
    "userId" INTEGER NOT NULL,
    "jobId" TEXT NOT NULL,
    "offerAmount" INTEGER,
    "notes" TEXT NOT NULL,
    "aiWritten" BOOLEAN NOT NULL DEFAULT false,
    "writtenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfferNote_pkey" PRIMARY KEY ("userId","jobId")
);

-- CreateTable
CREATE TABLE "SearchTipAnswer" (
    "userId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "accepted" BOOLEAN NOT NULL,
    "answeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchTipAnswer_pkey" PRIMARY KEY ("userId","kind","value")
);

-- AddForeignKey
ALTER TABLE "OfferNote" ADD CONSTRAINT "OfferNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferNote" ADD CONSTRAINT "OfferNote_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SearchTipAnswer" ADD CONSTRAINT "SearchTipAnswer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

