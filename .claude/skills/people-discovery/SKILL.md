---
name: people-discovery
description: Rules for finding hiring managers, recruiters or any named person in Job Search Hunter. Use for any work on contacts, contact evidence, provider adapters, email checks, outreach drafts or contact data retention.
---

# People discovery

These rules come from the approved People Intelligence plan (2 December 2026). They apply to every
contact feature, in the API, the web app and the phone app.

## Never

- Never invent a person, a title or an email address. Every contact has at least one evidence
  record with the source URL (or provider and record id) and the date it was read.
- Never build email addresses from patterns (`first.last@domain`). An email exists only when a
  page published it or a provider returned it.
- Never send email by itself. The app drafts; the user copies the text or opens their mail app.
  Any outreach automation needs a legal review first.
- Never scrape LinkedIn or sites whose terms forbid it. Public does not mean free to reuse.
- Never use MCP tools (JobsPipe, Crustdata, Firecrawl or others) inside the product.
- Never share contacts between users. All contact data belongs to one user.

## Sources, in order

Stop as soon as there are enough good contacts.

1. **Job ad.** The contact named in `Job.description` or `Job.raw` ("Ihr Ansprechpartner",
   "Ihre Ansprechpartnerin", "Kontakt", "Fragen beantwortet", "Contact"). Deterministic
   extraction (rules and regular expressions) first.
   Then the **full job page** (`people/job-page.ts`): the job's own link, or the employer page
   (`externeUrl`) of an Arbeitsagentur job, read once with robots.txt obeyed, its JobPosting data
   first and without menus and footer. Job boards and social sites (LinkedIn, Indeed, StepStone,
   Arbeitsagentur and others) are never opened.
2. **Company pages.** Impressum, team, about, career and press pages on the company's own domain
   (`Company.domain`, or the one the user typed). When neither exists, the website may be taken
   from the job page (its JobPosting `hiringOrganization`, or a link whose host holds the company
   name), saved for that user only as `found` until they tick or reject it. Never guessed.
3. **User-added.** A person the user enters, with the link where they found them.
4. **Paid providers.** Hunter.io (`people/hunter.client.ts`, `hunter-people.service.ts`) runs only
   when the user saved their own `HUNTER` key in Settings › API keys › People finder. One Domain
   Search per people search (by website, else company name), personal addresses with a full name
   only, at most `PEOPLE_PROVIDER_DAILY_LIMIT` (20) a day per user. The answer is checkpointed on
   the background job so a retry does not pay twice. Proof: the first public page Hunter lists,
   Hunter's record as the quote; email state `PROVIDER_VALID` / `PROVIDER_RISKY` from its
   checker. Approved 2026-12-06 after the market review.
5. **Search results (Brave).** "Find automatically" in the People tab (`people/brave.client.ts`,
   `linkedin-search.service.ts`) asks the Brave Search API, with the user's own `BRAVE` key,
   for `site:linkedin.com/in` profiles at the company: 1 request per click, at most
   `PEOPLE_WEB_SEARCH_DAILY_LIMIT` (10) a day per user. LinkedIn itself is never opened. Brave's
   terms forbid storing results, so the list is only shown; a person the user ticks is saved
   through `addContact` as `USER_ADDED` with the profile link. Approved 2026-12-07 (mockup).

AI (the user's key or the Gemini free tier) is an optional extra pass. It must return the exact
quote it used, and the result is kept only if that quote is found in the source text. Basic
discovery must work with no AI key at all.

## Fetching pages

- Only through `apps/api/src/job-page/safe-fetch.ts`.
- Read and obey `robots.txt`. Check the site's terms when they forbid automated reading.
- At most 1 request per second and 6 pages per company per run. Cache results.

## Three separate scores

Never combine them into one number. Show them separately and sort by role relevance first.

- **Role relevance:** how close the person's role is to this job. Order: contact named in the job
  ad, then the hiring team's engineering or product leaders, then recruiters and talent
  acquisition, then general HR. An Impressum representative (Geschäftsführer, Vorstand) is a
  legal contact, not a hiring manager: rank them low unless the company is very small and the
  ad points to them.
- **Evidence confidence:** how sure we are the person and the facts are real: number and kind of
  independent sources, and whether the quote matched.
- **Evidence freshness:** age of the newest evidence. Old evidence is shown as old, not hidden.

## Verification states

Keep the state per source and show its meaning in words. Never call an MX check "verified".

| State            | Meaning shown to the user                               |
| ---------------- | ------------------------------------------------------- |
| `PUBLISHED`      | The address is printed on this page (link, date).       |
| `USER_ADDED`     | You added it.                                           |
| `MX_FOUND`       | The domain can receive email. The mailbox is unchecked. |
| `MX_MISSING`     | The domain has no mail server.                          |
| `PROVIDER_VALID` | The provider's checker said valid (name, date).         |
| `PROVIDER_RISKY` | Catch-all or unknown, per the provider.                 |
| `BOUNCED`        | A message to it came back.                              |

## Duplicates

- Merge automatically only on the same email address within one user's contacts.
- Two people with the same name are **not** merged automatically, even at the same company.
  Show "Possibly the same person" and let the user merge.
- A contact keeps all its evidence records and can be linked to many jobs.

## GDPR and UWG

- Store the source of every fact (GDPR Art. 14(2)(f)).
- Art. 14 information: at the latest with the first message, or within one month. Drafts
  include one line on where the details came from and how to object.
- Objections go into a suppression record (hashed email, per user) that stops the contact from
  being shown or drafted again.
- Contacts are in the account export and are deleted with the account.
- Retention: the 90-day default review period was approved on 2026-12-02. The detailed rules
  below are a proposal; the owner confirms them in the Phase 1 design.
  - A contact with no activity is deleted 90 days after its newest evidence.
  - A contact linked to an active application stays while the application is active, then the
    90 days start.
  - A replied conversation is kept 90 days after the last reply or the application closing,
    whichever is later.
  - `CONTACTED` is not kept for ever: it follows the same rules.
  - Suppression records keep only what blocks the address (hashed email, reason, date) and stay
    until the user removes them.
- UWG §7: an email to someone about a job they advertised is usually treated as an application;
  a speculative email to someone with no open role may count as advertising. Say this in a
  tooltip. This is not legal advice.

## Rollout

Admins first, behind a feature flag or allowlist, then all users after the owner approves.

## Tests

- Unit: extraction rules (German and English ads), name folding (ä, ö, ü, ß, "Dr.", "Prof."),
  quote check, the three scores, duplicate rules, verification state labels.
- API e2e: the background handler run twice gives no duplicate contacts or evidence; one user
  never sees another user's contacts; account export and delete include contacts.
