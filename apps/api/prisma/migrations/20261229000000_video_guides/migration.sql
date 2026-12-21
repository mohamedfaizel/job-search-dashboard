-- CreateEnum
CREATE TYPE "VideoLanguage" AS ENUM ('ALL', 'EN', 'DE');

-- CreateTable
CREATE TABLE "VideoGuide" (
    "id" SERIAL NOT NULL,
    "youtubeId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "language" "VideoLanguage" NOT NULL DEFAULT 'ALL',
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VideoGuide_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VideoGuide_youtubeId_key" ON "VideoGuide"("youtubeId");

-- CreateIndex
CREATE INDEX "VideoGuide_visible_position_idx" ON "VideoGuide"("visible", "position");
