-- AlterEnum
ALTER TYPE "ApiKeyKind" ADD VALUE 'JSEARCH';

-- AlterEnum
ALTER TYPE "ImportSource" ADD VALUE 'JSEARCH';

-- AlterEnum
ALTER TYPE "JobSource" ADD VALUE 'JSEARCH';

-- AlterTable
ALTER TABLE "ApiKey" ADD COLUMN     "blockedMonth" TEXT,
ADD COLUMN     "monthlyLimit" INTEGER,
ADD COLUMN     "used" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "usedMonth" TEXT,
ADD COLUMN     "warnedMonth" TEXT;
