-- "My resume" (the look of your uploaded master resume) is the default template now.
ALTER TABLE "DocumentStyle" ALTER COLUMN "resumeTemplate" SET DEFAULT 'resume';

-- Everyone moves to My resume once; anyone can pick another template again afterwards.
UPDATE "DocumentStyle" SET "resumeTemplate" = 'resume';
