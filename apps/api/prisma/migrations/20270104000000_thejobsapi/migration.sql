-- The Jobs API: a new job source with each user's own key.
ALTER TYPE "ApiKeyKind" ADD VALUE 'THEJOBSAPI';
ALTER TYPE "ImportSource" ADD VALUE 'THEJOBSAPI';
ALTER TYPE "JobSource" ADD VALUE 'THEJOBSAPI';

-- Requests left this month on the user's The Jobs API plan, as its last answer said.
ALTER TABLE "ApiKey" ADD COLUMN "requestsLeft" INTEGER;
