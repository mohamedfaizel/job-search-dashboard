# ADR-002: Redis and BullMQ behind the Postgres outbox

- **Status:** accepted (owner approved design v4 on 2026-12-07), built in PRs #242 to #247
- **Replaces:** the "no Redis, no BullMQ" part of ADR-001. Everything else in ADR-001 stays:
  one modular monolith, one NestJS app, the outbox as the only way to start background work.
- **Design:** https://claude.ai/artifact/9czgeRhBGsR6AainmyhQGd

## Why

The app is meant to serve many users. Background work (apply kits, imports, mail reading, people
searches, Gmail sending) must keep running when an API copy restarts, run on more than one
worker, and be fair between users. The Postgres poller from ADR-001 works, but scaling it means
more polling of the main database, and it has no good per-user fairness or delayed jobs. BullMQ on
Redis gives queues, delays and job schedulers, and we keep Postgres as the source of truth.

## Decision

1. **Postgres stays the truth.** Every job is a `BackgroundJob` row first (transactional outbox).
   Redis only ever holds `{ backgroundJobId }`. A lost Redis is rebuilt from Postgres.
2. **API and worker are separate processes.** `RUN_MODE=api|worker|all` (`src/run-mode.ts`,
   `src/worker.ts`). Same code, scaled on their own.
3. **The relay** (`src/queue/relay.service.ts`) takes unpublished QUEUED rows
   `FOR UPDATE SKIP LOCKED`, adds each to its queue with job id `bj-<row id>`, then marks it
   published. A second add of the same id does nothing.
4. **Queues** (`src/queue/queue-config.ts`): `ai`, `resume-matcher` (one at a time in the whole
   cluster), `sync`, `email` (Gmail sending), `system`.
5. **Claim with a fencing token.** The worker adapter loads the row and claims it with a
   conditional update (`claimById`). `lockedBy` is the fencing token on every write, a lease
   sweep returns rows whose worker died. A finished row is never claimed again.
6. **Per-user permits** (2 running AI jobs, 20 waiting, Admin › Limits) are counted in Postgres
   inside the claim transaction, under `pg_advisory_xact_lock`. No permit: the job moves to
   delayed for 3 to 10 seconds. We use **free BullMQ only**; its group feature is Pro (paid).
7. **Timed tasks** keep their `@Cron` decorators. With BullMQ, `src/queue/schedules.service.ts`
   turns each into a job scheduler (one tick for the whole cluster), and long loops run as one
   small job per user (`fanOut`).
8. **Limits in Redis** (`src/common/limits`): one Lua step `INCR` + `PEXPIRE`, hashed keys with the
   `{jsh}` prefix, 300 ms timeout. Redis down: login falls back to the in-memory limiter, page
   reads are refused (`LIMITS_UNAVAILABLE`), jobs wait in Postgres.
9. **One engine.** BullMQ is the only way jobs reach workers. The old Postgres poller and
   `QUEUE_DRIVER=postgres` were retired (see below). `queue:rebuild` fills the queues again from
   Postgres after Redis lost its data.
10. **Admin › Queues** shows counts from Postgres, worker heartbeats, outbox lag and given-up jobs
    (error code only, never user data), with Retry and Remove.

## Delivery is still at least once

Handlers must be safe to run twice: unique indexes, upserts, `checkpoint` after paid steps,
`dedupeKey` on bell notes and events, and the provider's idempotency key where it has one. A
crash after a paid call and before its checkpoint can repeat that one call.

Gmail sending has no idempotency key, so it uses a stricter rule: the attempt becomes `SENDING`
before the call, and a run that finds `SENDING` never calls Gmail again. It becomes `UNKNOWN`,
the app searches Sent for its own Message-ID, and otherwise the user decides.

## Deployment

- **Stage 1 (now):** one Redis 7 container next to the app: password, no public port,
  `appendonly yes`, `appendfsync everysec`, `maxmemory-policy noeviction`.
- **Stage 2 (later):** managed Redis with a replica and failover, TLS, one ACL user each for API
  and worker. Move when there is a second app server, a promised uptime, or Redis above ~1 GB.

## Retiring the Postgres driver

Done on 2026-12-15, with the owner's written OK (after a week on BullMQ; the owner chose to skip
the planned drills). Removed: the polling claim in `JobRunnerService`, the `QUEUE_DRIVER` switch,
`queue:cutover`, and the second CI e2e run. `QUEUE_DRIVER=postgres` now stops the start with a
clear message; no line or `bullmq` is fine. Kept: every `BackgroundJob` column (the claim uses the
lease columns), the 15-second lease sweep, `queue:rebuild`. No migration, so reverting that PR is
the way back if it is ever needed.

## Consequences

- One more service to run (Redis). If it stops, the website keeps working and background work
  pauses, then catches up from Postgres.
- New background work still starts with `OutboxService.enqueue` and `JobRunnerService.register`;
  the queue a job uses comes from `queueFor()`.
