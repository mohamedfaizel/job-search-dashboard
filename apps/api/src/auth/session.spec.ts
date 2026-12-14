import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSessionCookieOptions, sessionCookieOptions } from './session';

describe('session cookie options', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('keeps the cookie on one host when no domain is set (localhost)', () => {
    vi.stubEnv('SESSION_COOKIE_DOMAIN', '');
    expect(sessionCookieOptions()).not.toHaveProperty('domain');
    expect(clearSessionCookieOptions()).not.toHaveProperty('domain');
  });

  it('shares the cookie with app. and api. when a domain is set', () => {
    vi.stubEnv('SESSION_COOKIE_DOMAIN', ' jobsearchhunter.online ');
    vi.stubEnv('NODE_ENV', 'production');
    expect(sessionCookieOptions()).toMatchObject({
      domain: 'jobsearchhunter.online',
      secure: true,
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    // Clearing needs the same domain, or the browser keeps the cookie.
    expect(clearSessionCookieOptions()).toMatchObject({ domain: 'jobsearchhunter.online' });
    expect(clearSessionCookieOptions()).not.toHaveProperty('maxAge');
  });
});
