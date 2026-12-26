-- New saved searches no longer write a cover letter by themselves: CL writes it on click.
-- Existing searches keep their setting.
-- AlterTable
ALTER TABLE "SavedSearch" ALTER COLUMN "kitWriteCover" SET DEFAULT false;
