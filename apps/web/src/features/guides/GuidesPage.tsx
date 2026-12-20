'use client';

import type { GuideId } from '@jobsearch/data';
import { GUIDE_GROUPS, guideOf, guidesFor, useMe } from '@jobsearch/data';
import { ChevronDown, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { GuideBody, usePlaceNames } from '../../components/GuideTip';
import { Icon } from '../../components/Icon';

/**
 * All guides: every feature that needs a key, a sign-in or a switch first, with its steps and
 * links, grouped and searchable. Admin guides show for admins only.
 */
export function GuidesPage() {
  const t = useTranslations('Guide');
  const words = useTranslations('Guide.guides');
  const { data: me } = useMe();
  const places = usePlaceNames();
  const searchId = useId();
  const [query, setQuery] = useState('');
  const ids = guidesFor({ admin: me?.role === 'ADMIN', web: true });
  const needle = query.trim().toLowerCase();
  // Search the title and the text; the steps hold place names that would match too much.
  const found = ids.filter(
    (id) =>
      needle === '' ||
      `${words(`${id}.title`)} ${words(`${id}.text`, places)}`.toLowerCase().includes(needle),
  );
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{t('all.title')}</h1>
        <p className="text-sm text-slate-600">{t('all.intro')}</p>
      </div>
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          {t('all.search')}
        </label>
        <Icon
          icon={Search}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
        />
        <input
          id={searchId}
          type="search"
          value={query}
          placeholder={t('all.search')}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-base sm:text-sm"
        />
      </div>
      {found.length === 0 && (
        <p role="status" className="text-sm text-slate-600">
          {t('all.none', { query: query.trim() })}
        </p>
      )}
      {GUIDE_GROUPS.map((group) => {
        const inGroup = found.filter((id) => guideOf(id).group === group);
        if (inGroup.length === 0) return null;
        return (
          <section key={group} aria-labelledby={`guides-${group}`} className="space-y-1.5">
            <h2 id={`guides-${group}`} className="text-sm font-bold text-slate-900">
              {t(`group.${group}`)}
            </h2>
            <ul className="space-y-1.5">
              {inGroup.map((id) => (
                <GuideItem key={id} id={id} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** One guide, folded: its title opens the steps and the buttons. */
function GuideItem({ id }: { id: GuideId }) {
  const t = useTranslations(`Guide.guides.${id}`);
  return (
    <li>
      <details className="group rounded-lg border border-slate-200 bg-white open:border-t-4 open:border-t-brand-400">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
          <span className="flex-1">{t('title')}</span>
          <Icon
            icon={ChevronDown}
            className="text-slate-500 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="px-3 pb-3 text-sm">
          <GuideBody id={id} showTitle={false} />
        </div>
      </details>
    </li>
  );
}
