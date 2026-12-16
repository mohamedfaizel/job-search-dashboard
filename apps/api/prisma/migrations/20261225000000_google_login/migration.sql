-- Sign in with Google, email codes and 2-step login.
ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
ADD COLUMN "googleId" TEXT,
ADD COLUMN "totpSecret" TEXT,
ADD COLUMN "totpPending" TEXT,
ADD COLUMN "totpEnabledAt" TIMESTAMP(3),
ADD COLUMN "totpBackup" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Accounts made before this change keep logging in as before: they count as checked.
UPDATE "User" SET "emailVerifiedAt" = "createdAt";

CREATE UNIQUE INDEX "User_googleId_key" ON "User"("googleId");

CREATE TABLE "LoginCode" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "tries" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginCode_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LoginCode_userId_key" ON "LoginCode"("userId");

ALTER TABLE "LoginCode" ADD CONSTRAINT "LoginCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
