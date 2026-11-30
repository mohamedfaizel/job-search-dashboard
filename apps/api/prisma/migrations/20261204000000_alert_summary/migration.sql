-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "alertDigest" JSONB,
ADD COLUMN     "watchSuggestionsOff" TEXT[] DEFAULT ARRAY[]::TEXT[];
