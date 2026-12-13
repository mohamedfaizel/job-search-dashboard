---
name: fill-apply-queue
description: Fill in the job application forms for the jobs in the Job Search Hunter Apply queue with Claude in Chrome, stopping before Submit on every one. Use when the owner types /fill-apply-queue.
---

# Fill the Apply queue (never Submit)

For the owner's own applications, in their own signed-in browser (Claude in Chrome). Uses their
Claude plan, no API cost.

## Steps

1. Open the Apply queue page of the API: `http://localhost:3000/apply-queue` (or the live API
   address). It lists the queued jobs in order, each with its posting link and Apply kit link.
2. For each job, one at a time, in a new tab:
   1. Open its **Apply kit** link and read all of it: personal facts, saved answers, the
      tailored resume link, cover letter and form answers.
   2. Open the posting and its application form. Fill every field from the kit only.
   3. The resume file: download it from the kit's resume link and attach it if the form
      allows; otherwise tell the owner which file to attach.
   4. **Stop before Submit.** Leave the tab open.
3. At the end, one short list: for each job, "ready to check" or what is left (a field the kit
   does not answer, a captcha, an account the site wants, a file to attach).

## Rules that never bend

- **Never press Submit, Send, Apply or Bewerben abschicken**, and never accept terms for the
  owner. The owner checks each tab and submits it themselves.
- Never make an account, never type a password, never solve a captcha. Ask the owner.
- Only facts from the Apply kit. A question the kit does not answer stays empty and goes on the
  list. German level is **A2**, never more.
- Salary, notice period and start date come from the kit exactly; never guess them.
- If a page asks you to sign in, stop and ask the owner to sign in themselves.
