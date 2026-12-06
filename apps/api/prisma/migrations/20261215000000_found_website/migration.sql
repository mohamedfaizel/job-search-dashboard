-- A website the people search found by itself (from the job page), until you confirm it.
ALTER TABLE "CompanyWebsite" ADD COLUMN "found" BOOLEAN NOT NULL DEFAULT false;
