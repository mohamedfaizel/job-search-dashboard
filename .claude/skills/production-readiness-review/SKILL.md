---
name: production-readiness-review
description: Final readiness check of a Job Search Hunter feature branch before marking its pull request ready or asking the owner to merge. Use after implementation is finished.
---

# Production readiness review

Go through every point and report **pass** or **fix** with the file and line.

## Checks and CI

- CI is green: Gitleaks, format, lint, typecheck, unit and e2e coverage, build, Playwright.
- SonarCloud: no new issues; duplicated lines on new code at or under 3%.

## Security

- No secret in code, payloads, logs, error messages or GraphQL answers.
- Every resolver is protected (or deliberately `@Public()`), and every query filters by user.
- User-given and third-party URLs go through `job-page/safe-fetch.ts`.
- Input sizes are limited (`common/query-limits.ts`, class-validator).

## Background work

- Handlers are safe to run twice (at least once), use `checkpoint` for paid or slow steps, and
  return a `JobResult` for known failures. `onDead` is safe to repeat.
- No in-memory queues or flags. Crons that must run once use `CronLockService`.

## Cost

- Paid calls use the user's own key, are off by default, and have a daily cap.
- Duplicate spending is kept small: a checkpoint after each paid call, and the provider's
  idempotency key where it supports one. Checkpoints alone are not a guarantee: a crash after
  the provider charged but before the checkpoint is saved can repeat the call. The PR says
  whether that window remains for each provider.
- The feature works without an AI key.

## Privacy

- New personal data is in the account export and deletion, has a retention rule, and admins see
  only counts.
- Contact features follow the `people-discovery` skill (evidence, no invented data, no auto-send).
- Risky features are behind an admin-only flag or allowlist.

## UI and text

- Every string in English and German, on web and phone.
- Tooltips on new buttons; empty, loading and error states; works on a phone screen.
- No "Free" tag.

## Database

- `prisma-migration-review` done, and the owner's post-merge commands are in the PR body.

## Docs

- README updated if setup, environment variables or commands changed (`.env.example` too).

## Output

A checklist with pass / fix for each section, links to the lines to fix, and one sentence on
whether the PR is ready.
