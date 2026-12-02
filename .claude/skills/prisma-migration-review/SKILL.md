---
name: prisma-migration-review
description: Write or review a Prisma 7 schema change and migration in apps/api/prisma. Use whenever schema.prisma changes or a migration folder is added.
---

# Prisma migration review

## Make the migration

```bash
pnpm --filter @jobsearch/api exec prisma migrate dev --name <short_name> --create-only
pnpm --filter @jobsearch/api exec prisma generate
```

Read the generated SQL before applying it. Never run a bare `npx prisma` at the repo root.

## Check

1. **Name.** The folder continues the sequence in `apps/api/prisma/migrations`
   (`YYYYMMDDhhmmss_name`, later than the last one). The numbers are a sequence, not real dates.
   Never rename or edit a merged migration.
2. **Safe on existing data.** New columns on existing tables are nullable or have a default.
   No rewrite of large tables such as `Job`. Data changes are in the same migration and safe to run
   on an empty database too.
3. **Enums.** Adding a value is fine. Removing or renaming one needs a data step first.
4. **Idempotency.** Rows written by outbox handlers have the unique indexes that make a second
   run a no-op.
5. **Per user.** User-owned tables have `userId` with `onDelete: Cascade`, an index that starts with
   `userId`, are added to the account export (`MY_DATA` in `account/account.service.ts`), and are
   removed when the account is deleted.
6. **Personal data about others** (for example contacts) has a retention rule and a cleanup job.
7. **Secrets** are never in plain text columns; follow `ApiKey` (AES-256-GCM).
8. **Comments.** Each new model and unclear field has a `///` comment in plain English.
9. **Tests.** The e2e global setup migrates the test database cleanly. New tables the tests need
   empty are added to `resetDatabase` in `apps/api/test/helpers.ts`.
10. **Generated client** in `apps/api/src/generated` is regenerated and not edited by hand.

## Tell the owner after the merge

Put this in the PR body and in the reply (Windows PowerShell):

```powershell
git pull
# stop pnpm dev first (Ctrl+C)
pnpm --filter @jobsearch/api db:migrate
pnpm --filter @jobsearch/api exec prisma generate
pnpm dev
```

Prisma 7's `migrate dev` does not regenerate the client, so the generate step is needed.
