---
name: nestjs-feature
description: Build a new NestJS API feature in apps/api the way this repo does it. Use when adding a module, GraphQL resolver, service, external API client or background job handler.
---

# NestJS feature in this repo

Run the `architecture-review` skill first if the feature is new.

## Files

Copy the closest existing module (`jsearch/`, `adzuna/`, `arbeitsagentur/`, `insights/`).

```
apps/api/src/<feature>/
  <feature>.module.ts      imports PrismaModule, OutboxModule, ApiKeysModule as needed
  <feature>.service.ts     the logic
  <feature>.resolver.ts    GraphQL code-first; @CurrentUser() for the signed-in user
  <feature>.model.ts       @ObjectType / @InputType classes
  <name>.client.ts         one external API: fetch + AbortSignal.timeout, no SDK unless approved
  <name>.mapper.ts         turns the API's answer into our shape (all fields optional on input)
  *.spec.ts                unit tests next to the code
```

Register the module in `app.module.ts`.

## Conventions

- **Auth.** Resolvers are protected by default; `@Public()` opens one, `@Roles(Role.ADMIN)` limits
  it to admins. Every query filters by the signed-in user's id.
- **Errors.** `apiError(BadRequestException, 'CODE', 'message', details)` from
  `common/api-error.ts`. Add the code's EN and DE text in the web (`apps/web/messages`) and the
  phone app (`apps/mobile/src/i18n`).
- **Input.** class-validator decorators; list sizes from `common/query-limits.ts`.
- **Keys.** Read a user's key through `ApiKeysService` when the work runs; never pass it around.
- **Background work.** Inject `JobRunnerService` and call `register(kind, handler)` in
  `onModuleInit`; enqueue with `OutboxService.enqueue({ kind, userId, payload, dedupeKey, lane })`.
  Use `ctx.checkpoint` for steps that cost money or time, `ctx.progress` for what the page shows,
  and return a `JobResult` for known failures. The handler must be safe to run twice. A new kind
  goes to the `system` queue unless you add it to `queueFor()` in `queue/queue-config.ts`
  (`ai` for the user's AI key, `email` for sending, `sync` for fan-out). Never use BullMQ or Redis
  directly; rate limits that must hold across API copies use `common/limits`.
- **Web pages.** Third-party or user-given URLs only through `job-page/safe-fetch.ts`.
- **AI.** Optional. Use `completeWithKey` / `completeWithUsage` from `api-keys/ai-providers.ts`
  and record cost the way `ai-cost.ts` does. The feature must still work without a key.
- **Comments.** Plain English, short, saying why.

## Tests

- Unit (Vitest): `pnpm --filter @jobsearch/api test`.
- API e2e against a real database and Redis (`pnpm db:up`): `apps/api/test/<feature>.e2e-spec.ts`,
  using `createTestApp`, `resetDatabase` and `seedTestUsers` from `test/helpers.ts`. Mock outside
  APIs; never call a real paid API in tests. CI runs the e2e tests twice, with
  `QUEUE_DRIVER=postgres` and `bullmq`; run both locally for background work.
- A new table with a `userId` must be added to `test/isolation.e2e-spec.ts`.
- Test that one user cannot read or change another user's rows.
- While fixing, re-run only the failing tests.

## Before the PR

`pnpm format:check`, `pnpm lint`, `pnpm typecheck`, and the tests of the packages you touched.
Keep duplicated lines on new code at or under 3% (SonarCloud): share helpers instead of copying.
If `schema.prisma` changed, run the `prisma-migration-review` skill.
