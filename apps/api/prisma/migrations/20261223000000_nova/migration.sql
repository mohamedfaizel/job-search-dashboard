-- AlterEnum
ALTER TYPE "AiProvider" ADD VALUE 'NOVA';

-- AlterEnum
ALTER TYPE "ApiKeyKind" ADD VALUE 'NOVA';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "aiBackup" "AiProvider";
