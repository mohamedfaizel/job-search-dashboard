-- Admin › Limits › AI score tab. On by default, so nothing changes until an admin switches it off.
ALTER TABLE "AppSetting" ADD COLUMN "aiScoreOn" BOOLEAN NOT NULL DEFAULT true;
