-- "Rewrite my resume": the line changes of a job's resume, with your keep/undo choice per line.
-- AlterTable
ALTER TABLE "JobResume" ADD COLUMN "rewrite" JSONB;
