import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const PHONE_APP = `query { phoneApp { latestVersion downloadUrl } }`;

describe('the newest phone app', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({
      PHONE_APK_VERSION: ' 0.3.0 ',
      PHONE_APK_URL: 'https://expo.dev/artifacts/eas/abc.apk',
    });
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });

  it('tells a logged-in user the version and its download link', async () => {
    const res = await t.asUser<{ phoneApp: unknown }>(PHONE_APP);
    expect(res.data?.phoneApp).toEqual({
      latestVersion: '0.3.0',
      downloadUrl: 'https://expo.dev/artifacts/eas/abc.apk',
    });
  });
});
