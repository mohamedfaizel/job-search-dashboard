-- Profile › Jobs I never want: one word list for every saved search, and the German switch.
ALTER TABLE "Profile" ADD COLUMN "neverTitles" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Profile" ADD COLUMN "skipGerman" BOOLEAN NOT NULL DEFAULT true;
