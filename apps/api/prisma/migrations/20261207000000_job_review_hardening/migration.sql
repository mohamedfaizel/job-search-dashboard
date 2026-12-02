-- AlterTable
ALTER TABLE "BackgroundJob" ADD COLUMN     "checkpoint" JSONB,
ADD COLUMN     "deadHandledAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "dedupeKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");

-- Jobs given up before this version already ran their onDead.
UPDATE "BackgroundJob" SET "deadHandledAt" = "finishedAt" WHERE "status" = 'DEAD';
