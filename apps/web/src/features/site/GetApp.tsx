'use client';

import type { PhoneAppLink } from '@jobsearch/data';
import { usePhoneAppLinks } from '@jobsearch/data';
import { Download, Laptop, PlusCircle, Smartphone } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { Tip } from '../../components/Tip';
import { useInstallApp } from '../../lib/install-app';
import { WRAP } from './SiteChrome';

const BUTTON =
  'inline-flex items-center gap-2 rounded-lg bg-brand-400 px-4 py-2 text-sm font-bold text-black hover:bg-brand-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400';

function Card({
  icon,
  title,
  className = '',
  children,
}: {
  icon: LucideIcon;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`rounded-xl border border-neutral-800 bg-neutral-900 p-5 ${className}`}>
      <h3 className="flex items-center gap-2 text-lg font-bold text-white">
        <Icon icon={icon} />
        {title}
      </h3>
      {children}
    </div>
  );
}

function Soon({ text }: { text: string }) {
  const t = useTranslations('Site.getApp');
  return (
    <>
      <span className="mt-2 inline-block rounded-full border border-brand-400 px-2.5 py-0.5 text-xs text-brand-400">
        {t('soon')}
      </span>
      <p className="mt-2 text-sm text-neutral-400">{text}</p>
    </>
  );
}

/** A download button with its tooltip, and the QR code beside it on bigger screens. */
function DownloadLink({
  link,
  label,
  tip,
  how,
}: {
  link: PhoneAppLink;
  label: string;
  tip: string;
  how?: string;
}) {
  const t = useTranslations('Site.getApp');
  return (
    <>
      <p className="mt-1 text-sm text-neutral-400">
        {t('version', { version: link.version })}
        {how ? ` · ${how}` : ''}
      </p>
      <Tip text={tip}>
        <a href={link.url} rel="noreferrer" className={`${BUTTON} mt-4`}>
          <Icon icon={Download} />
          {label}
        </a>
      </Tip>
      {/* On a phone you tap the button; a QR code only helps on a computer. */}
      <div className="mt-4 hidden items-center gap-3 md:flex">
        <img
          src={`data:image/svg+xml;utf8,${encodeURIComponent(link.qrSvg)}`}
          alt={t('qr')}
          className="h-28 w-28 rounded-md bg-white p-1"
        />
        <p className="text-xs text-neutral-400">{t('scan')}</p>
      </div>
    </>
  );
}

/** Install the website itself as an app, where the browser allows it. */
function ComputerCard() {
  const t = useTranslations('Site.getApp');
  const app = useInstallApp();
  return (
    <Card icon={Laptop} title={t('computer')} className="hidden md:block">
      <p className="mt-1 text-sm text-neutral-400">{t('computerHow')}</p>
      {app.state === 'prompt' && (
        <Tip text={t('installTip')}>
          <button type="button" onClick={() => void app.install()} className={`${BUTTON} mt-4`}>
            <Icon icon={PlusCircle} />
            {t('install')}
          </button>
        </Tip>
      )}
      {app.state === 'installed' && (
        <p className="mt-4 text-sm font-medium text-brand-400">{t('installed')}</p>
      )}
      {(app.state === 'none' || app.state === 'ios') && (
        <p className="mt-4 text-xs text-neutral-500">{t('computerManual')}</p>
      )}
    </Card>
  );
}

/**
 * About us › Get the app (the account menu's "Get the app" opens it). The links come from
 * Admin › Phone app; a platform without a link says "Coming later".
 */
export function GetApp() {
  const t = useTranslations('Site.getApp');
  const links = usePhoneAppLinks().data;
  return (
    <section
      id="get-app"
      aria-labelledby="get-app-title"
      className="scroll-mt-4 border-t border-neutral-800 bg-black py-16 text-neutral-200"
    >
      <div className={WRAP}>
        <h2
          id="get-app-title"
          className="text-3xl font-bold tracking-tight text-balance text-white sm:text-4xl"
        >
          {t('title')}
        </h2>
        <p className="mt-2 mb-8 max-w-prose text-neutral-400">{t('sub')}</p>
        <div className="grid gap-4 md:grid-cols-3">
          <Card icon={Smartphone} title={t('android')}>
            {links?.android ? (
              <DownloadLink
                link={links.android}
                label={t('download')}
                tip={t('downloadTip')}
                how={t('androidHow')}
              />
            ) : (
              <Soon text={t('androidSoon')} />
            )}
          </Card>
          <Card icon={Smartphone} title={t('iphone')}>
            {links?.ios ? (
              <DownloadLink
                link={links.ios}
                label={t('iphoneDownload')}
                tip={t('iphoneDownloadTip')}
              />
            ) : (
              <Soon text={t('iphoneSoon')} />
            )}
          </Card>
          <ComputerCard />
        </div>
      </div>
    </section>
  );
}
