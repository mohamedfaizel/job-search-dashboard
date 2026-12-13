---
name: triage-new-jobs
description: Go through today's new jobs in Job Search Hunter and suggest keep (✓) or hide (✕) with one reason each, then hide only the ones the owner agrees to. Use when the owner types /triage-new-jobs.
---

# Triage the new jobs

For the owner's own job list, in their own signed-in browser (Claude in Chrome). Uses their
Claude plan, no API cost.

## Steps

1. Read what the owner wants: open `http://localhost:3001/profile` (or the live address) and
   note target roles, locations, skills, languages (German **A2**) and **Jobs I never want**.
2. Open `/jobs`, pick the **New** filter, and read every new job: title, company, place, Fit %,
   and the ad when the title alone does not decide it.
3. Show one table, best first:

   | ✓/✕ | Job | Company | Fit | Reason (one short line) |

   ✕ reasons are concrete: "needs fluent German (C1)", "senior people manager", "outside
   Berlin, not remote". When unsure, mark ✓ and say why it is worth a look.

4. Ask once: "Hide the ✕ jobs?" Only after the owner says yes (all, or the ones they name),
   press **Hide** on exactly those jobs. Leave every ✓ job as it is.
5. Say how many you hid and remind the owner that hidden jobs teach the search tuner (tips
   on Saved searches).

## Rules that never bend

- Never hide, delete, apply or change a status without the owner's yes in this chat.
- Never invent facts about a job. Quote the ad when a reason depends on it.
- If the page asks you to sign in, stop and ask the owner to sign in themselves.
