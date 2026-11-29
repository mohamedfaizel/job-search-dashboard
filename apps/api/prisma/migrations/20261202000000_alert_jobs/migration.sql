-- AlterEnum
ALTER TYPE "JobSource" ADD VALUE 'EMAIL_ALERT';

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "board" TEXT,
ADD COLUMN     "boardCheckedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "GmailAccount" ADD COLUMN     "alertsCheckedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "HiddenJob" ADD COLUMN     "reason" TEXT;

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "alertJobs" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "alertSendersOff" TEXT[] DEFAULT ARRAY[]::TEXT[];
