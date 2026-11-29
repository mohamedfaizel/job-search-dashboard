-- AlterEnum
ALTER TYPE "ApiKeyKind" ADD VALUE 'ADZUNA';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ImportSource" ADD VALUE 'ADZUNA';
ALTER TYPE "ImportSource" ADD VALUE 'ARBEITNOW';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "JobSource" ADD VALUE 'ADZUNA';
ALTER TYPE "JobSource" ADD VALUE 'ARBEITNOW';

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "alsoOn" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "SavedSearch" ADD COLUMN     "extraSources" "ImportSource"[] DEFAULT ARRAY[]::"ImportSource"[];
