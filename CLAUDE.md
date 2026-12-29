# Job Search Hunter: notes for Claude

A job search dashboard: Next.js web app, NestJS GraphQL API, PostgreSQL through Prisma 7, and
an Expo phone app, in one pnpm + Turborepo monorepo. The owner works on Windows (PowerShell in
VS Code) and is learning full-stack development, so explain steps in short, plain words.

## Layout

| Path             | What                                                                      |
| ---------------- | ------------------------------------------------------------------------- |
| `apps/api`       | NestJS 12, GraphQL code-first (Apollo), Prisma 7 (`prisma/schema.prisma`) |
| `apps/web`       | Next.js App Router on :3001, next-intl (`messages/en.json`, `de.json`)    |
| `apps/mobile`    | Expo phone app (`src/i18n` for EN/DE)                                     |
| `apps/storybook` | Storybook stories for Chromatic                                           |
| `packages/data`  | Shared GraphQL client, TanStack Query hooks, Redux                        |

Each API feature is one folder in `apps/api/src/<feature>`. Each web screen is a folder in
`apps/web/src/features/<feature>`. `apps/web/AGENTS.md` is written by Next.js itself: read the
docs in `node_modules/next/dist/docs/` before writing Next.js code.

## Commands

Run from the repo root. Node 24 and pnpm 10.

- `pnpm dev`: everything in watch mode. `pnpm db:up`: PostgreSQL and Redis in Docker.
- `pnpm format:check`, `pnpm lint`, `pnpm typecheck`: the same checks CI runs.
- `pnpm test` (unit), `pnpm test:e2e` (API against a real database, needs `TEST_DATABASE_URL`),
  `pnpm --filter @jobsearch/web test:browser` (Playwright, run `pnpm build` first).
- One package: `pnpm --filter @jobsearch/api test`. While fixing, re-run only the failing tests.
- Prisma: always `pnpm --filter @jobsearch/api ...`. Never run a bare `npx prisma` at the root:
  it downloads another Prisma version.

## Rules that are easy to miss

- **Design first.** The owner approves a mockup before any feature work starts.
- **Background work** goes through the outbox (`apps/api/src/outbox`, ADR-001 and
  `docs/adr/ADR-002-redis-bullmq.md`): enqueue with `OutboxService`, run with
  `JobRunnerService.register(kind, handler)`. Postgres is the truth; BullMQ on Redis only carries
  job ids (the old Postgres poller is retired). Pick the queue in `queueFor()`.
  Delivery is **at least once**, so every handler must be safe to repeat. Never claim
  at-most-once. Payloads hold ids, never secrets. No in-memory queues or `running` flags, no
  microservices, free BullMQ only (no Pro). Timed tasks stay `@Cron` methods guarded by
  `CronLockService`; with BullMQ they become job schedulers by themselves
  (`src/queue/schedules.service.ts`), and long per-user loops use its `fanOut`.
- **Per-user data.** Every user-owned row has `userId` with `onDelete: Cascade`, every query
  filters by the signed-in user, and new personal data is added to the account export
  (`account/account.service.ts`, `MY_DATA`) and deletion. Admins see counts, never users' data.
- **Keys.** A user's own API keys live in `ApiKey`, encrypted with AES-256-GCM; only the last 4
  characters are ever shown. Gitleaks runs in CI.
- **Pages from the web.** Fetch user-given or third-party URLs only through
  `job-page/safe-fetch.ts` (blocks private networks, caps size and time).
- **AI is optional.** Features must work without an AI key; AI (Claude, OpenAI or the Gemini free
  tier, `api-keys/ai-providers.ts`) only improves the result.
- **No MCP in the product.** MCP servers are developer tools only. The running app never calls one.
- **Contacts and outreach:** follow the `people-discovery` skill.
- **Errors:** `apiError(Exception, 'CODE', 'message')` from `common/api-error.ts`; the web and
  phone turn codes into EN and DE text.

## Schema changes

Follow the `prisma-migration-review` skill. Migration folder names are a sequence, not real dates;
never rename a merged one. Add new tables to `resetDatabase` in `apps/api/test/helpers.ts` when
the e2e tests need them empty. After a merge with a migration, give the owner these steps:

```powershell
git pull
# stop pnpm dev first (Ctrl+C), Windows locks the generated client
pnpm --filter @jobsearch/api db:migrate
pnpm --filter @jobsearch/api exec prisma generate
pnpm dev
```

`prisma migrate dev` does not regenerate the client in Prisma 7, so the generate step is needed.

## Git and PRs

- Never force-push. If a branch is behind, merge `origin/main` into it.
- SonarCloud: duplicated lines on new code must stay at or under 3%.
- CI must be green: Gitleaks, format, lint, typecheck, unit and e2e coverage, build, Playwright.
- Before marking a PR ready, run the `production-readiness-review` skill.

## Writing for the owner and the UI

- Short, simple sentences. Comments in code are plain English and explain why.
- Every UI string in English and German. New buttons and controls get a tooltip.
- Tick and X icon buttons with tooltips are preferred. Colours: black and gold (German flag).
- Tooltips: one look (white, gold top), one open at a time, one ⓘ per place (`HelpInfo`, or
  GuideTip `text`). Only for icon buttons, cut-off text (`data-tip-cut`) and things that aren't
  clear on their own. No tip that repeats the visible words, and none on a ✕ close button
  (`lib/needless-tip.ts` drops them on the web; `TipButton` on the phone).
- My Jobs never pushes the table down: search results float top right (`find/FindAlert.tsx`).
- Never show a "Free" tag. The paid job source is called "JobsPipe" in the UI (code still says
  `JOBHUNTER`/`jobhunter`).
- The owner's German level on resumes is A2, never B2.

## Skills in this repo

`.claude/skills/`: `architecture-review`, `people-discovery`, `nestjs-feature`,
`prisma-migration-review`, `production-readiness-review`. For the owner's own job search:
`tailor-resume`, `triage-new-jobs`, `fill-apply-queue` (see `docs/automation/claude-code-runs.md`).
