-- AlterTable
ALTER TABLE "User" ADD COLUMN     "jobCleanupDays" INTEGER DEFAULT 7,
ADD COLUMN     "jobCleanupLastAt" TIMESTAMP(3),
ADD COLUMN     "jobCleanupLastCount" INTEGER,
ADD COLUMN     "jobCleanupWarnedAt" TIMESTAMP(3),
ADD COLUMN     "skippedCleanupDays" INTEGER DEFAULT 60;

-- CreateTable
CREATE TABLE "RemovedJob" (
    "userId" INTEGER NOT NULL,
    "externalId" TEXT NOT NULL,
    "removedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RemovedJob_pkey" PRIMARY KEY ("userId","externalId")
);

-- CreateIndex
CREATE INDEX "RemovedJob_removedAt_idx" ON "RemovedJob"("removedAt");

-- AddForeignKey
ALTER TABLE "RemovedJob" ADD CONSTRAINT "RemovedJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
