import type { CookieOptions } from 'express';

export const SESSION_COOKIE = 'session';
export const SESSION_DAYS = 7;

/**
 * On a server the web app (app.<domain>) and the API (api.<domain>) are two hosts. Without a
 * Domain the browser keeps the cookie for the API host only, so the web app's page guard never
 * sees it and sends you back to /login. SESSION_COOKIE_DOMAIN (e.g. jobsearchhunter.online)
 * shares it with both. Empty on localhost, where one host serves both.
 */
function cookieDomain(): string | undefined {
  const domain = process.env['SESSION_COOKIE_DOMAIN']?.trim();
  return domain ? domain : undefined;
}

/**
 * httpOnly: page JavaScript can't read it, so an XSS bug can't steal the session.
 * sameSite lax: other sites can't make the browser send it with their requests.
 * secure: HTTPS only once deployed (localhost is plain HTTP).
 */
export function sessionCookieOptions(): CookieOptions {
  return {
    ...clearSessionCookieOptions(),
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  };
}

/** Same options as when the cookie was set (minus its lifetime), or the browser keeps it. */
export function clearSessionCookieOptions(): CookieOptions {
  const domain = cookieDomain();
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env['NODE_ENV'] === 'production',
    path: '/',
    ...(domain ? { domain } : {}),
  };
}
