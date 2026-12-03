-- People readiness PR C: remember "Keep separate" pairs (L1) and an index for the daily
-- clean-up of old searches (L9). Additive only: a new table and an index, no data change.

-- CreateTable
CREATE TABLE "ContactSeparate" (
    "userId" INTEGER NOT NULL,
    "contactId" INTEGER NOT NULL,
    "otherId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactSeparate_pkey" PRIMARY KEY ("contactId","otherId")
);

-- CreateIndex
CREATE INDEX "ContactSeparate_userId_idx" ON "ContactSeparate"("userId");

-- CreateIndex
CREATE INDEX "ContactSeparate_otherId_idx" ON "ContactSeparate"("otherId");

-- CreateIndex
CREATE INDEX "PeopleSearch_updatedAt_idx" ON "PeopleSearch"("updatedAt");

-- AddForeignKey
ALTER TABLE "ContactSeparate" ADD CONSTRAINT "ContactSeparate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactSeparate" ADD CONSTRAINT "ContactSeparate_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactSeparate" ADD CONSTRAINT "ContactSeparate_otherId_fkey" FOREIGN KEY ("otherId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
