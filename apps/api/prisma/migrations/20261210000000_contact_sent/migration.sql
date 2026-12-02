-- "I sent it" on an outreach draft: only a note of the date, the app never sends anything.
-- Additive and nullable, so existing rows need no backfill and the table is not rewritten.
ALTER TABLE "ContactJob" ADD COLUMN "sentAt" TIMESTAMP(3);
