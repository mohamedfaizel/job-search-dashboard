-- A job board key can be switched off on My Jobs ("Find jobs" skips it) without deleting it.
ALTER TABLE "ApiKey" ADD COLUMN "paused" BOOLEAN NOT NULL DEFAULT false;
