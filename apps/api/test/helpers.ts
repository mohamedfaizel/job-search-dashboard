import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Redis } from 'ioredis';
import { http, HttpResponse } from 'msw';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import type { GoogleGrant } from '../src/gmail/gmail.client';
import { READ_SCOPE } from '../src/gmail/gmail.client';
import { PrismaService } from '../src/prisma/prisma.service';
import { resolveRunMode } from '../src/run-mode';
import { TEST_DATABASE_URL, TEST_REDIS_URL } from './env';

export interface GqlResult<T> {
  data?: T;
  errors?: { message: string; extensions?: Record<string, unknown> }[];
}

type Gql = <T = Record<string, unknown>>(
  query: string,
  variables?: Record<string, unknown>,
) => Promise<GqlResult<T>>;

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  server: Server;
  /** Calls GraphQL as the admin, so feature tests don't have to log in first. */
  gql: Gql;
  /** Calls GraphQL with no session cookie. */
  anonymous: Gql;
  /** Calls GraphQL as a regular (non-admin) user. */
  asUser: Gql;
  /** A `Cookie` header value for the admin (user 1) or the regular user (user 2), for REST calls. */
  cookieFor: (role: 'ADMIN' | 'USER') => string;
}

/** Empties the tests' Redis database (only ever database 1 of TEST_REDIS_URL). */
export async function flushTestRedis(): Promise<void> {
  const redis = new Redis(TEST_REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
  try {
    await redis.connect();
    await redis.flushdb();
  } finally {
    redis.disconnect();
  }
}

/** Boots the whole API (same modules as production) against the test database. */
export async function createTestApp(env: Record<string, string> = {}): Promise<TestApp> {
  // Set before the app boots; ConfigModule never overrides variables that already exist.
  Object.assign(process.env, {
    DATABASE_URL: TEST_DATABASE_URL,
    REDIS_URL: TEST_REDIS_URL,
    // Tests call the scheduler directly instead of waiting for its cron.
    SCHEDULER_ENABLED: 'false',
    STILL_OPEN_CHECK_ENABLED: 'false',
    // No PDF renderer unless a test brings its own fake one: downloads are plain PDFs.
    PDF_RENDERER_URL: '',
    // Most People tests switch it on for everyone; people-rollout-lock.e2e-spec checks the lock.
    PEOPLE_EVERYONE_UNLOCKED: 'true',
    ...env,
  });

  // Each test file starts with no limit counts (pages read), like a fresh API process did.
  await flushTestRedis();

  // Same modules as main.ts for the RUN_MODE a test asks for (all when none).
  const mode = resolveRunMode({ RUN_MODE: env['RUN_MODE'] ?? 'all' }, []);
  process.env['RUN_MODE'] = mode;
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.boot()],
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();

  const prisma = app.get(PrismaService);
  const server = app.getHttpServer() as Server;
  // Sessions are signed tokens, so tests can mint one without a user row in the database.
  const jwt = app.get(JwtService);
  const cookieFor = (role: 'ADMIN' | 'USER') =>
    `session=${jwt.sign({ sub: role === 'ADMIN' ? 1 : 2, role })}`;

  const caller =
    (cookie?: string): Gql =>
    async <T>(query: string, variables?: Record<string, unknown>) => {
      const req = request(server).post('/graphql');
      if (cookie) void req.set('Cookie', cookie);
      const res = await req.send({ query, variables });
      return res.body as GqlResult<T>;
    };

  return {
    app,
    prisma,
    server,
    gql: caller(cookieFor('ADMIN')),
    anonymous: caller(),
    asUser: caller(cookieFor('USER')),
    cookieFor,
  };
}

const TRUNCATE_ALL =
  'TRUNCATE "Job", "Company", "SyncRun", "SavedSearch", "User", "AppSetting", "Invite", "BackgroundJob", "CompanySite", "CompanySitePage", "VideoGuide" RESTART IDENTITY CASCADE';

export async function resetDatabase(prisma: PrismaService): Promise<void> {
  // Work the last test started in the background (a queued job, a fire-and-forget write) can
  // still hold row locks. TRUNCATE then meets it and Postgres stops one side with a deadlock
  // (40P01). Nothing was changed, so trying again a moment later is safe.
  for (let attempt = 1; ; attempt++) {
    try {
      await prisma.$executeRawUnsafe(TRUNCATE_ALL);
      return;
    } catch (error) {
      if (attempt >= 5 || !String(error).includes('40P01')) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100 * attempt));
    }
  }
}

/** Rows for the users behind the minted sessions (1 = admin, 2 = user), for tables that link to them. */
export async function seedTestUsers(prisma: PrismaService): Promise<void> {
  await prisma.user.createMany({
    data: [
      { id: 1, email: 'admin@example.com', name: 'Admin', passwordHash: 'x', role: 'ADMIN' },
      { id: 2, email: 'user@example.com', name: 'User', passwordHash: 'x' },
    ],
  });
  // So an account made in the test (a sign-up) gets id 3, not 1 again.
  await prisma.$executeRawUnsafe(`SELECT setval(pg_get_serial_sequence('"User"', 'id'), 2)`);
}

/**
 * Fake Resume-Matcher settings endpoints: the AI queue puts the user's key and model in before
 * each AI run and takes the key out after. `log` records each change, in order.
 */
export function rmConfigHandlers(rmUrl: string, log: string[] = []) {
  return [
    http.post(`${rmUrl}/api/v1/config/api-keys`, async ({ request }) => {
      log.push(`keys ${JSON.stringify(await request.json())}`);
      return HttpResponse.json({ message: 'ok', updated_providers: [] });
    }),
    http.put(`${rmUrl}/api/v1/config/llm-api-key`, async ({ request }) => {
      const body = (await request.json()) as { provider: string; model: string };
      log.push(`llm ${body.provider} ${body.model}`);
      return HttpResponse.json({ provider: body.provider, model: body.model, api_key: '…' });
    }),
  ];
}

/** Saves a Claude key in Settings, which every Resume-Matcher AI run needs. */
export async function saveAiKey(gql: Gql, value = 'sk-ant-test-key'): Promise<void> {
  const res = await gql(
    `mutation ($value: String!) { saveApiKey(input: { kind: ANTHROPIC, value: $value }) { kind } }`,
    { value },
  );
  if (res.errors) throw new Error(res.errors[0]?.message);
}

/**
 * Puts every saved job on this user's Job posts list, as if they had imported the same jobs too.
 * Each user sees only their own list, so tests where two users act on one job need this.
 */
export async function listAllJobsFor(prisma: PrismaService, userId: number): Promise<void> {
  const jobs = await prisma.job.findMany({ select: { id: true } });
  await prisma.userJob.createMany({
    data: jobs.map((job) => ({ userId, jobId: job.id })),
    skipDuplicates: true,
  });
}

/**
 * What a faked Google sign-in returns: reading Gmail allowed, a verified email. Pass more scopes
 * (or other fields) to test "Connect Google" with all 3 permissions, or Sign in with Google.
 */
export function grant(over: Partial<GoogleGrant> & { email: string }): GoogleGrant {
  return {
    refreshToken: 'refresh',
    scopes: [READ_SCOPE],
    sub: `google-${over.email}`,
    name: 'Ada',
    emailVerified: true,
    ...over,
  };
}
