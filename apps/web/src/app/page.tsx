import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AFTER_LOGIN } from '@/lib/safe-next';
import { SESSION_COOKIE } from '@/proxy';

/**
 * The bare address has no page of its own. proxy.ts already sends you on before this runs; this
 * is the same rule in case the proxy is skipped: logged in to My Jobs, otherwise to About us.
 */
export default async function Home() {
  const loggedIn = (await cookies()).has(SESSION_COOKIE);
  redirect(loggedIn ? AFTER_LOGIN : '/about');
}
