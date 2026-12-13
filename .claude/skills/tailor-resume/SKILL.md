---
name: tailor-resume
description: Write a tailored resume, cover letter and form answers for one job in Job Search Hunter and save them to that job. Use when the owner types /tailor-resume with a job (link, id or "title at company").
---

# Tailor a resume for one job

For the owner's own job search, in their own signed-in browser (Claude in Chrome). Uses their
Claude plan, no API cost. Nothing is sent to an employer.

## Steps

1. Find the job. The web app runs at `http://localhost:3001` (or the live address the owner
   uses). Open `/jobs?job=<id>`; if you only have a title and company, search My Jobs for it.
   Ask once if two jobs match.
2. Open the job's **Apply kit** tab and press **Show the prompt**. Read the whole prompt with
   the page text: it holds the master resume, the job ad, the owner's profile facts and the
   app's rules. Follow that prompt exactly, it is the source of truth.
3. Write the reply in the prompt's format, with the marker lines in English as written:
   `=== RESUME ===`, `=== COVER LETTER ===`, `=== FORM ANSWERS ===`, `=== CHECK ===`.
4. Paste it into the **Paste reply and save** box on the same tab and press **Save reply**.
   Check that Resume, Cover letter and Form answers all say "found".
5. Report in a few short lines: what you saved, the job keywords now covered, and the keywords
   still missing ("add only if true").

## Rules that never bend

- Only true facts from the master resume, the profile and the Story Bank. Never invent a job,
  a degree, a number, a tool or a date. A missing keyword stays missing: list it in CHECK.
- German level is **A2** everywhere (resume, letter, answers). Never write B1, B2 or "fluent".
- Write in the job ad's language (German ad: German, "Sie" form in the letter).
- Never press Submit or Apply on any job site. This skill only saves text in the app.
- If the page asks you to sign in, stop and ask the owner to sign in themselves.
