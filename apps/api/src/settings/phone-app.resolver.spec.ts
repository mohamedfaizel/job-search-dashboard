import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { PhoneAppResolver } from './phone-app.resolver';

const phoneApp = (env: Record<string, string>) =>
  new PhoneAppResolver(new ConfigService(env)).phoneApp();

describe('PhoneAppResolver', () => {
  it('says nothing for a typo, a plain http link or nothing set', () => {
    const none = { latestVersion: null, downloadUrl: null };
    expect(phoneApp({ PHONE_APK_VERSION: 'v0.3', PHONE_APK_URL: 'https://x.test/a.apk' })).toEqual(
      none,
    );
    expect(phoneApp({ PHONE_APK_VERSION: '0.3.0', PHONE_APK_URL: 'http://x.test/a.apk' })).toEqual(
      none,
    );
    expect(phoneApp({})).toEqual(none);
  });
});
