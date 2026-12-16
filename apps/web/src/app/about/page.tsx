import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { AppFrame } from '@/components/AppFrame';
import { IntroContent, IntroPage } from '@/features/site/IntroPage';
import { SESSION_COOKIE } from '@/proxy';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Site.about');
  return { title: t('metaTitle') };
}

/**
 * About us: the intro page, opened from the i in the app's header. Logged in, it sits inside the
 * app (the same header, with the i lit up). A logged-out visitor lands here from / and sees
 * the public header.
 */
export default async function About({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const loggedIn = (await cookies()).has(SESSION_COOKIE);
  // Settings › Account sends you here after deleting your account.
  const deleted = (await searchParams)['deleted'] === '1';
  if (!loggedIn) return <IntroPage loggedIn={false} current="about" deleted={deleted} />;
  return (
    <AppFrame>
      <IntroContent loggedIn />
    </AppFrame>
  );
}
