import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { AFTER_LOGIN, safeNextPath } from './lib/safe-next';

/** The httpOnly cookie the API sets when you log in (apps/api/src/auth/session.ts). */
export const SESSION_COOKIE = 'session';

const AUTH_PAGES = new Set(['/login', '/signup']);
/** Pages anyone can open, logged in or not. */
const PUBLIC_PAGES = new Set(['/about', '/impressum', '/privacy']);

/**
 * Runs on the server before a page renders. It only checks that the session cookie is there:
 * the API still checks that the cookie is valid on every request. If it has expired, the page
 * sends you to /login itself (see AppFrame).
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const loggedIn = request.cookies.has(SESSION_COOKIE);

  // The bare address: logged in you go to My Jobs, otherwise to About us.
  if (pathname === '/') {
    return NextResponse.redirect(new URL(loggedIn ? AFTER_LOGIN : '/about', request.url));
  }

  if (AUTH_PAGES.has(pathname)) {
    if (!loggedIn) return NextResponse.next();
    // Already logged in: skip the login page.
    const next = safeNextPath(request.nextUrl.searchParams.get('next'), AFTER_LOGIN);
    return NextResponse.redirect(new URL(next, request.url));
  }

  if (PUBLIC_PAGES.has(pathname)) return NextResponse.next();

  if (loggedIn) return NextResponse.next();
  const login = new URL('/login', request.url);
  login.searchParams.set('next', pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  // Every page, but not Next's own files (_next), the favicon or other files with a dot.
  matcher: ['/((?!_next/|favicon.ico|.*\\..*).*)'],
};
