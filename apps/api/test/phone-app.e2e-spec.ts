import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const PHONE_APP = `query { phoneApp { latestVersion downloadUrl
  android { version url qrSvg savedAt } ios { version url savedAt } } }`;
const SET = `mutation($input: SetPhoneAppLinkInput!) { setPhoneAppLink(input: $input) {
  latestVersion downloadUrl android { version url savedAt } ios { version url savedAt } } }`;
const CLEAR = `mutation($platform: PhonePlatform!) { clearPhoneAppLink(platform: $platform) {
  latestVersion android { version } ios { version } } }`;

interface Link {
  version: string;
  url: string;
  qrSvg?: string;
  savedAt: string | null;
}
interface PhoneApp {
  latestVersion: string | null;
  downloadUrl: string | null;
  android: Link | null;
  ios: Link | null;
}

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
    const res = await t.asUser<{ phoneApp: PhoneApp }>(PHONE_APP);
    expect(res.data?.phoneApp).toMatchObject({
      latestVersion: '0.3.0',
      downloadUrl: 'https://expo.dev/artifacts/eas/abc.apk',
      android: { version: '0.3.0', savedAt: null },
      ios: null,
    });
    expect(res.data?.phoneApp.android?.qrSvg).toContain('<svg');
  });

  it('shows the links to visitors too, for About us', async () => {
    const res = await t.anonymous<{ phoneApp: PhoneApp }>(PHONE_APP);
    expect(res.errors).toBeUndefined();
    expect(res.data?.phoneApp.latestVersion).toBe('0.3.0');
  });

  it('lets an admin save and clear links; a saved one wins over .env', async () => {
    const android = await t.gql<{ setPhoneAppLink: PhoneApp }>(SET, {
      input: { platform: 'ANDROID', version: ' 0.4.0 ', url: 'https://expo.dev/b.apk ' },
    });
    expect(android.data?.setPhoneAppLink).toMatchObject({
      latestVersion: '0.4.0',
      downloadUrl: 'https://expo.dev/b.apk',
      android: { version: '0.4.0', url: 'https://expo.dev/b.apk' },
    });
    expect(android.data?.setPhoneAppLink.android?.savedAt).not.toBeNull();

    const ios = await t.gql<{ setPhoneAppLink: PhoneApp }>(SET, {
      input: { platform: 'IOS', version: '1.0', url: 'https://testflight.apple.com/join/x' },
    });
    expect(ios.data?.setPhoneAppLink.ios).toMatchObject({ version: '1.0' });

    const visitor = await t.anonymous<{ phoneApp: PhoneApp }>(PHONE_APP);
    expect(visitor.data?.phoneApp.ios?.url).toBe('https://testflight.apple.com/join/x');

    const clearedIos = await t.gql<{ clearPhoneAppLink: PhoneApp }>(CLEAR, { platform: 'IOS' });
    expect(clearedIos.data?.clearPhoneAppLink.ios).toBeNull();
    // Clearing Android falls back to the .env lines.
    const cleared = await t.gql<{ clearPhoneAppLink: PhoneApp }>(CLEAR, { platform: 'ANDROID' });
    expect(cleared.data?.clearPhoneAppLink).toMatchObject({
      latestVersion: '0.3.0',
      android: { version: '0.3.0' },
    });
  });

  it('refuses a wrong version, a plain http link and non-admins', async () => {
    const badVersion = await t.gql(SET, {
      input: { platform: 'ANDROID', version: 'v1', url: 'https://x.test/a.apk' },
    });
    expect(badVersion.errors?.[0]?.extensions?.['apiCode']).toBe('PHONE_APP_VERSION');
    const badLink = await t.gql(SET, {
      input: { platform: 'ANDROID', version: '1.0.0', url: 'http://x.test/a.apk' },
    });
    expect(badLink.errors?.[0]?.extensions?.['apiCode']).toBe('PHONE_APP_LINK');
    const user = await t.asUser(SET, {
      input: { platform: 'ANDROID', version: '1.0.0', url: 'https://x.test/a.apk' },
    });
    expect(user.errors).toBeDefined();
    const visitor = await t.anonymous(CLEAR, { platform: 'IOS' });
    expect(visitor.errors).toBeDefined();
  });
});
