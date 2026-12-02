-- CreateTable
CREATE TABLE "CompanySite" (
    "host" TEXT NOT NULL,
    "robotsOk" BOOLEAN NOT NULL,
    "robots" JSONB NOT NULL DEFAULT '{}',
    "pages" JSONB NOT NULL DEFAULT '{}',
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanySite_pkey" PRIMARY KEY ("host")
);
