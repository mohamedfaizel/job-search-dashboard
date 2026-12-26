-- Admin › Phone app: the Android and iPhone download links shown on About us › Get the app.
ALTER TABLE "AppSetting" ADD COLUMN     "phoneAndroidSavedAt" TIMESTAMP(3),
ADD COLUMN     "phoneAndroidUrl" TEXT,
ADD COLUMN     "phoneAndroidVersion" TEXT,
ADD COLUMN     "phoneIosSavedAt" TIMESTAMP(3),
ADD COLUMN     "phoneIosUrl" TEXT,
ADD COLUMN     "phoneIosVersion" TEXT;
