-- Autopilot rewrites your master resume by default, also for searches you already have.
ALTER TABLE "SavedSearch" ADD COLUMN "kitRewrite" BOOLEAN NOT NULL DEFAULT true;
