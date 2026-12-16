-- Translate on the Ad tab: AI translations of a job ad, one per user, job and app language.
-- CreateTable
CREATE TABLE "JobTranslation" (
    "userId" INTEGER NOT NULL,
    "jobId" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobTranslation_pkey" PRIMARY KEY ("userId","jobId","language")
);

-- CreateIndex
CREATE INDEX "JobTranslation_userId_createdAt_idx" ON "JobTranslation"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "JobTranslation" ADD CONSTRAINT "JobTranslation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobTranslation" ADD CONSTRAINT "JobTranslation_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

