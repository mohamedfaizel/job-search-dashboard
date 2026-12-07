---
name: architecture-review
description: Review a feature design or implementation plan for Job Search Hunter against ADR-001 and ADR-002 before code is written. Use when a new module, background work, external API, data model or outreach feature is proposed.
---

# Architecture review

Use this before any code for a new feature, and again if the plan changes a lot.

## Read first

- `CLAUDE.md` at the repo root and `docs/adr/ADR-002-redis-bullmq.md`.
- `apps/api/src/outbox/outbox.types.ts` and `job-runner.service.ts` (the durable outbox), and
  `apps/api/src/queue/queue-config.ts` (which BullMQ queue a job kind goes to).
- The `BackgroundJob` model in `apps/api/prisma/schema.prisma`.
- A module that already does something similar (for an external API: `jsearch/`, `adzuna/`,
  `arbeitsagentur/`; for background work: `insights/reply-match.service.ts`).

## Check each point

Answer each with **pass**, **change** (say what) or **question** (for the owner).

1. **Shape.** One NestJS module in `apps/api/src/<feature>`, inside the modular monolith. It runs
   in the API and worker processes (`RUN_MODE`); no new service, no microservice. Redis is used
   only through the outbox relay and `common/limits`, never as a store of truth.
2. **Background work.** Slow, retryable or paid work goes through `OutboxService.enqueue` and a
   handler registered with `JobRunnerService.register`; the queue comes from `queueFor()`. Never
   add to BullMQ directly, and keep payloads to ids. No in-memory queues, Maps or `running`
   flags. Timed tasks are `@Cron` with `CronLockService` (they become BullMQ schedulers by
   themselves); long per-user loops use `SchedulesService.fanOut`. Free BullMQ only, no Pro.
3. **At least once.** Every handler is safe to run twice: unique indexes, upserts, or
   `checkpoint`. Never claim at-most-once delivery. For paid calls, a checkpoint after each call
   reduces duplicate spending but cannot remove it: if the worker crashes after the provider
   charged and before the checkpoint is saved, the retry calls again. Send the provider's
   idempotency key where it supports one (for example derived from the job id and step), and
   otherwise accept and document that a small duplicate-charge window remains. Where a repeat
   is never acceptable (sending a mail), mark the row "in progress" before the call and never
   call again from that state (see Gmail sending in ADR-002). Both queue drivers must pass.
4. **Failures.** Known failures (missing key, refused key, plan used up) return a `JobResult`
   (`failed` or `partial`) or throw `PermanentJobError`. `onDead` is safe to repeat.
5. **Secrets.** Payloads hold ids only. Keys are read from `ApiKey` when the handler runs. Nothing
   secret in logs, errors or GraphQL answers.
6. **External calls.** Each API has its own `*.client.ts` with a timeout, maps 401/403/429 to
   clear errors, uses the user's own key, and uses a `lane` when the provider has rate limits.
   Third-party web pages go through `job-page/safe-fetch.ts`.
7. **Per-user data.** `userId` with `onDelete: Cascade`, filtered in every query, included in the
   account export and deletion, with a retention rule if it holds personal data about others.
8. **No AI needed.** The feature works without an AI key. AI only improves the result.
9. **No MCP in the product.** The running app never depends on an MCP server.
10. **Clients.** Web and phone app both considered; GraphQL code-first models; EN and DE text.
11. **Rollout.** Risky features start behind an admin-only flag or allowlist.
12. **Design approved.** The owner approved a mockup before development.

## Output

1. A table of the 12 points with pass / change / question.
2. The three most important changes, in plain words.
3. Open questions for the owner, each with a recommended answer.

Do not write code during the review.
