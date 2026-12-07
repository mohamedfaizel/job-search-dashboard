-- AlterTable
ALTER TABLE "AppSetting" ADD COLUMN     "aiRunningPerUser" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "waitingJobsPerUser" INTEGER NOT NULL DEFAULT 20;

-- AlterTable
ALTER TABLE "BackgroundJob" ADD COLUMN     "priority" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "queue" TEXT;

-- CreateIndex
CREATE INDEX "BackgroundJob_status_publishedAt_idx" ON "BackgroundJob"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "BackgroundJob_userId_status_idx" ON "BackgroundJob"("userId", "status");
