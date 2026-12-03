-- People readiness L8 and L11. Both checks run first and stop the migration with a clear
-- message before anything changes, so nothing a user saved is lost silently.
DO $$
BEGIN
  -- L8: Contact.note and Contact.sentAt were never written by the app ("I sent it" is kept per
  -- job on ContactJob.sentAt). They are dropped only when every row is empty.
  IF EXISTS (SELECT 1 FROM "Contact" WHERE "note" <> '' OR "sentAt" IS NOT NULL) THEN
    RAISE EXCEPTION 'People clean-up stopped: some Contact rows have a note or sentAt. Nothing was changed.';
  END IF;
  -- L11: every ContactJob row must belong to the same user as its contact.
  IF EXISTS (
    SELECT 1 FROM "ContactJob" cj
    JOIN "Contact" c ON c."id" = cj."contactId"
    WHERE cj."userId" <> c."userId"
  ) THEN
    RAISE EXCEPTION 'People clean-up stopped: a ContactJob row names another user''s contact. Nothing was changed.';
  END IF;
END $$;

-- AlterTable
ALTER TABLE "Contact" DROP COLUMN "note",
DROP COLUMN "sentAt";

-- CreateIndex
CREATE UNIQUE INDEX "Contact_id_userId_key" ON "Contact"("id", "userId");

-- The link now points at (contact id, user id): the database refuses another user's contact.
ALTER TABLE "ContactJob" DROP CONSTRAINT "ContactJob_contactId_fkey";

ALTER TABLE "ContactJob" ADD CONSTRAINT "ContactJob_contactId_userId_fkey" FOREIGN KEY ("contactId", "userId") REFERENCES "Contact"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;
