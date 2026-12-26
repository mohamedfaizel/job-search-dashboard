import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import type { AppSetting } from '../generated/prisma/client';
import { PhoneAppResolver } from './phone-app.resolver';
import type { SettingsService } from './settings.service';

const EMPTY = {
  phoneAndroidVersion: null,
  phoneAndroidUrl: null,
  phoneAndroidSavedAt: null,
  phoneIosVersion: null,
  phoneIosUrl: null,
  phoneIosSavedAt: null,
};

const phoneApp = (env: Record<string, string>, row: Partial<AppSetting> = {}) => {
  const settings = { get: () => Promise.resolve({ ...EMPTY, ...row }) };
  return new PhoneAppResolver(
    new ConfigService(env),
    settings as unknown as SettingsService,
  ).phoneApp();
};

describe('PhoneAppResolver', () => {
  it('says nothing for a typo, a plain http link or nothing set', async () => {
    const none = { latestVersion: null, downloadUrl: null, android: null, ios: null };
    expect(
      await phoneApp({ PHONE_APK_VERSION: 'v0.3', PHONE_APK_URL: 'https://x.test/a.apk' }),
    ).toEqual(none);
    expect(
      await phoneApp({ PHONE_APK_VERSION: '0.3.0', PHONE_APK_URL: 'http://x.test/a.apk' }),
    ).toEqual(none);
    expect(await phoneApp({ PHONE_APK_VERSION: '0.3.0', PHONE_APK_URL: 'not a link' })).toEqual(
      none,
    );
    expect(await phoneApp({})).toEqual(none);
  });

  it('hides a saved link that is no longer valid instead of falling back to .env', async () => {
    const res = await phoneApp(
      { PHONE_APK_VERSION: '0.3.0', PHONE_APK_URL: 'https://x.test/a.apk' },
      {
        phoneAndroidVersion: 'bad',
        phoneAndroidUrl: 'https://x.test/b.apk',
        phoneIosVersion: '1.0',
        phoneIosUrl: 'ftp://x.test',
      },
    );
    expect(res).toEqual({ latestVersion: null, downloadUrl: null, android: null, ios: null });
  });
});
