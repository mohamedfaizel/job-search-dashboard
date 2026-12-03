-- People readiness PR B (H3, M2): daily AI and hourly search counts per user, a lease so one
-- search reads a company site at a time, and a 7-day shared cache of public company pages.
-- Additive only: one nullable column and two new tables, no rewrite, no backfill.

-- AlterTable
ALTER TABLE "CompanySite" ADD COLUMN     "lockedUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CompanySitePage" (
    "url" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "finalUrl" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "html" TEXT NOT NULL DEFAULT '',
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanySitePage_pkey" PRIMARY KEY ("url")
);

-- CreateTable
CREATE TABLE "PeopleUsage" (
    "userId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "window" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PeopleUsage_pkey" PRIMARY KEY ("userId","kind","window")
);

-- CreateIndex
CREATE INDEX "CompanySitePage_host_idx" ON "CompanySitePage"("host");

-- CreateIndex
CREATE INDEX "CompanySitePage_readAt_idx" ON "CompanySitePage"("readAt");

-- AddForeignKey
ALTER TABLE "PeopleUsage" ADD CONSTRAINT "PeopleUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
