-- Rollback of migration 20261214000000_outreach_intelligence (only if it must be undone).
-- Loses only Phase 2 outreach data: ContactJob.sentAt was kept, so Phase 1 "I sent it" stays.
-- Run with psql. The last line removes it from Prisma's list, so `prisma migrate deploy` can apply it again later.
BEGIN;
DROP TABLE IF EXISTS "OutreachEvent";
DROP TABLE IF EXISTS "OutreachMessage";
DROP TABLE IF EXISTS "OutreachThread";
DROP TYPE IF EXISTS "OutreachEventType";
DROP TYPE IF EXISTS "OutreachOrigin";
DROP TYPE IF EXISTS "OutreachStatus";
DROP TYPE IF EXISTS "OutreachChannel";
DROP TYPE IF EXISTS "OutreachPurpose";
ALTER TABLE "ContactJob" DROP COLUMN IF EXISTS "roleKindByUser";
ALTER TABLE "AppSetting" DROP COLUMN IF EXISTS "outreachRollout";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261214000000_outreach_intelligence';
COMMIT;
