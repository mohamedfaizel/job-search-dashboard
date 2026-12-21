-- New accounts use Gemini (it has a free tier); existing accounts keep their choice.
ALTER TABLE "User" ALTER COLUMN "aiProvider" SET DEFAULT 'GEMINI';

-- Your own message templates (connection note, recruiter message, thank-you) per language.
CREATE TABLE "MessageTemplate" (
    "userId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageTemplate_pkey" PRIMARY KEY ("userId","kind","language")
);

ALTER TABLE "MessageTemplate" ADD CONSTRAINT "MessageTemplate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
