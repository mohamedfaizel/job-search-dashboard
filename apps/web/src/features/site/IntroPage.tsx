import { Check } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Icon } from '../../components/Icon';
import { FeatureSlider } from './FeatureSlider';
import { GetApp } from './GetApp';
import { LegalLinks } from './LegalLinks';
import { MakerWelcome, SiteHeader, WRAP } from './SiteChrome';
import { VideoGuides } from './VideoGuides';

const H2 = 'text-3xl font-bold tracking-tight text-balance sm:text-4xl';

/**
 * The intro page, open to everyone at / and at /about (the i in the app's header). Top to
 * bottom: the maker's welcome (big desk photo, who built the app and why, Message / LinkedIn /
 * GitHub, dedication), the video guides (when admins added any), what it does (one slider with
 * the five main parts), privacy, Get the app (phone and computer), a last call to action, then Impressum · Privacy policy.
 */
export function IntroPage({
  loggedIn,
  current,
  deleted = false,
}: {
  loggedIn: boolean;
  current?: 'about';
  /** Just deleted their account (Settings › Account): says it worked. */
  deleted?: boolean;
}) {
  return (
    <div className="bg-white text-slate-900">
      <SiteHeader loggedIn={loggedIn} {...(current ? { current } : {})} />
      <main id="main">
        {deleted && <DeletedNote />}
        <IntroContent loggedIn={loggedIn} />
      </main>
    </div>
  );
}

function DeletedNote() {
  const t = useTranslations('Site.about');
  return (
    <div className={`${WRAP} mt-4`}>
      <p
        role="status"
        className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm font-medium text-emerald-800"
      >
        <Icon icon={Check} inline />
        {t('deleted')}
      </p>
    </div>
  );
}

/** The page's sections without a header, so the app can show them inside its own frame. */
export function IntroContent({ loggedIn }: { loggedIn: boolean }) {
  const t = useTranslations('Site.about');
  return (
    <>
      <MakerWelcome title={t('title')} page loggedIn={loggedIn} />
      <VideoGuides />
      <WhatItDoes />
      <Trust />
      <GetApp />
      <FinalCall loggedIn={loggedIn} />
      <LegalLinks className={`${WRAP} py-6 text-center`} />
    </>
  );
}

/** The five main parts of the app in one slider, instead of a long page of sections. */
function WhatItDoes() {
  const t = useTranslations('Site.slider');
  return (
    <section
      id="features"
      aria-labelledby="features-title"
      className="scroll-mt-4 bg-slate-100 py-16"
    >
      <div className={WRAP}>
        <span className="inline-block rounded bg-brand-400 px-2 py-0.5 text-xs font-bold tracking-wide text-black uppercase">
          {t('tag')}
        </span>
        <h2 id="features-title" className={`mt-3 ${H2}`}>
          {t('title')}
        </h2>
        <p className="mt-2 mb-8 max-w-prose text-slate-600">{t('sub')}</p>
        <FeatureSlider />
      </div>
    </section>
  );
}

function Trust() {
  const t = useTranslations('Site.trust');
  const items = [1, 2, 3, 4] as const;
  return (
    <section aria-labelledby="trust-title" className="bg-black py-16 text-neutral-200">
      <div className={`${WRAP} grid items-center gap-10 md:grid-cols-[1fr_260px]`}>
        <div>
          <h2 id="trust-title" className={`${H2} text-white`}>
            {t('title')}
          </h2>
          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            {items.map((n) => (
              <div key={n}>
                <h3 className="font-bold text-brand-400">{t(`t${n}Title`)}</h3>
                <p className="mt-1 text-neutral-300">{t(`t${n}`)}</p>
              </div>
            ))}
          </div>
        </div>
        <img
          src="/site/phone-app.jpg"
          alt={t('phoneAlt')}
          width={520}
          height={885}
          loading="lazy"
          className="mx-auto w-56 rounded-[1.8rem] border-8 border-neutral-800 md:w-full"
        />
      </div>
    </section>
  );
}

/** Visitors are asked to sign up; someone logged in goes back to My Jobs. */
function FinalCall({ loggedIn }: { loggedIn: boolean }) {
  const t = useTranslations('Site');
  return (
    <section className="bg-brand-400 py-14 text-center">
      <div className={WRAP}>
        <h2 className={H2}>{t('final.title')}</h2>
        <p className="mx-auto mt-3 max-w-prose">{t('final.text')}</p>
        <Link
          href={loggedIn ? '/jobs' : '/signup'}
          className="mt-6 inline-flex w-full items-center justify-center rounded-lg bg-black px-6 py-3 font-bold text-brand-400 hover:bg-neutral-800 sm:w-auto"
        >
          {loggedIn ? t('nav.openApp') : t('hero.cta')}
        </Link>
      </div>
    </section>
  );
}
