'use client';

import type { PeopleRollout } from '@jobsearch/data';
import {
  useAdminGmailSending,
  useAdminUsers,
  useAppSettings,
  useSetPeopleAllowed,
  useUpdateAppSettings,
} from '@jobsearch/data';
import { Check, Lock, X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { GuideTip } from '../../../components/GuideTip';
import { Icon } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';

const STEPS: PeopleRollout[] = ['OFF', 'ADMINS', 'ALLOWLIST', 'EVERYONE'];
/** The most accounts the chosen list can hold (the server refuses the 11th). */
const ALLOWLIST_MAX = 10;
/** Steps the server refuses until the owner sets PEOPLE_EVERYONE_UNLOCKED (same rule as the API). */
const LOCKED: Record<'people' | 'outreach' | 'gmail', PeopleRollout[]> = {
  people: ['EVERYONE'],
  outreach: ['ALLOWLIST', 'EVERYONE'],
  gmail: ['EVERYONE'],
};

/** Gmail sending in numbers, on one line: counts only, never who got a mail or what it said. */
function GmailSendCounts() {
  const t = useTranslations('Admin.people');
  const counts = useAdminGmailSending();
  if (!counts.data) return null;
  const items = [
    ['gmailAllowed', counts.data.usersAllowed],
    ['gmailSentToday', counts.data.sentToday],
    ['gmailUnknown', counts.data.unknown],
  ] as const;
  return (
    <dl className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-700">
      {items.map(([key, value]) => (
        <div key={key} className="flex items-baseline gap-1.5">
          <dt>{t(key)}</dt>
          <dd className="text-sm font-bold text-slate-900">{value}</dd>
        </div>
      ))}
      <InfoTip label={t('gmailHeading')} text={t('gmailPrivacy')} />
      <GuideTip id="adminGmailSend" />
    </dl>
  );
}

/** The four columns, shown once above the rows (on a phone each dot carries its own label). */
const GRID =
  'grid grid-cols-4 items-center gap-y-1 sm:grid-cols-[minmax(0,2.2fr)_repeat(4,minmax(0,1fr))]';

/**
 * One feature on one line: its name with an ⓘ, then a dot for each of the four steps (off,
 * admins, admins and ticked accounts, everyone). Locked steps show a lock and say why.
 */
function RolloutRow({
  name,
  heading,
  sub,
  intro,
  value,
  locked,
  busy,
  onChange,
}: {
  name: string;
  heading: string;
  /** A few words under the name, e.g. "needs People". */
  sub: string;
  intro: string;
  value: PeopleRollout;
  /** Steps shown greyed out with a lock. */
  locked: PeopleRollout[];
  busy: boolean;
  onChange: (id: PeopleRollout) => void;
}) {
  const t = useTranslations('Admin.people');
  const titleId = `${name}-title`;
  return (
    <div role="group" aria-labelledby={titleId} className={`${GRID} px-4 py-2.5`}>
      <div className="col-span-4 min-w-0 sm:col-span-1">
        <div className="flex items-center gap-1.5">
          <span id={titleId} className="text-sm font-semibold text-slate-900">
            {heading}
          </span>
          <InfoTip label={heading} text={intro} />
          <GuideTip id="adminPeople" />
        </div>
        <p className="text-xs text-slate-600">{sub}</p>
      </div>
      {STEPS.map((id) => {
        const isLocked = locked.includes(id);
        return (
          <Tip text={isLocked ? t('lockedTip') : t(`stepTip.${id}`)} key={id}>
            <label
              htmlFor={`${name}-${id}`}
              className={`flex flex-col items-center gap-0.5 py-1 ${isLocked ? 'cursor-not-allowed text-slate-400' : 'cursor-pointer'}`}
            >
              {isLocked ? (
                <>
                  <input
                    id={`${name}-${id}`}
                    type="radio"
                    name={name}
                    checked={value === id}
                    disabled
                    onChange={() => undefined}
                    className="sr-only"
                  />
                  <LockIcon />
                  <span className="sr-only">{t('locked')}</span>
                </>
              ) : (
                <input
                  id={`${name}-${id}`}
                  type="radio"
                  name={name}
                  checked={value === id}
                  disabled={busy}
                  onChange={() => {
                    onChange(id);
                  }}
                  className={dot}
                />
              )}
              <span className="text-[11px] text-slate-600 sm:sr-only">{t(`step.${id}`)}</span>
            </label>
          </Tip>
        );
      })}
    </div>
  );
}

/** A round radio, black ring with a gold centre when picked. */
const dot =
  'h-6 w-6 cursor-pointer appearance-none rounded-full border-2 border-slate-300 bg-white checked:border-[7px] checked:border-slate-900 checked:bg-brand-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60';

function LockIcon() {
  return <Icon icon={Lock} className="my-1" />;
}

/** How many not-yet-chosen accounts show before you type a name. */
const SHOW_OTHERS = 5;

/**
 * Admin › People: who can use People Intelligence, and separately who can save messages and get
 * follow-up reminders (Outreach, D1). It starts with admins only; then admins and
 * the accounts ticked here; then everyone, after the owner approves. Each change works at once.
 * Outreach also needs People: someone without People never sees it. Gmail sending (starts Off)
 * also needs Outreach, and each person still allows sending per address in Settings.
 * All three sit in one small table: one line per feature, one dot per step.
 */
export function PeopleRolloutPanel({ meId }: { meId: number }) {
  const t = useTranslations('Admin.people');
  const format = useFormatter();
  const errorText = useErrorText();
  const settings = useAppSettings();
  const update = useUpdateAppSettings();
  const users = useAdminUsers();
  const allow = useSetPeopleAllowed();
  const [find, setFind] = useState('');

  if (settings.isPending) return <p className="text-sm text-slate-600">{t('loading')}</p>;
  if (settings.isError) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {errorText(settings.error)}
      </p>
    );
  }
  const rollout = settings.data.peopleRollout;
  const others = (users.data ?? []).filter((u) => u.id !== meId && u.role !== 'ADMIN');
  const error = update.error ?? allow.error ?? users.error;
  const locked = settings.data.peopleLocked;
  const chosen = others.filter((u) => u.peopleAllowed);
  const full = chosen.length >= ALLOWLIST_MAX;
  // Not chosen yet: the first few, or the ones whose name or email has the typed text.
  const needle = find.trim().toLowerCase();
  const matches = others.filter(
    (u) =>
      !u.peopleAllowed && (needle === '' || `${u.name} ${u.email}`.toLowerCase().includes(needle)),
  );
  const shown = [...chosen, ...matches.slice(0, SHOW_OTHERS)];
  // "Added by Anna, 7 Dec 2026": who ticked the account and when (the account's own record).
  const addedLine = (at: string, by: string | null) => {
    const date = format.dateTime(new Date(at), { day: 'numeric', month: 'short', year: 'numeric' });
    return by ? t('addedBy', { name: by, date }) : t('added', { date });
  };
  const rows = [
    {
      name: 'people-rollout',
      heading: t('heading'),
      sub: t('peopleSub'),
      intro: `${t('intro')} ${t('offKeeps')}`,
      value: rollout,
      locked: locked ? LOCKED.people : [],
      key: 'peopleRollout' as const,
    },
    {
      name: 'outreach-rollout',
      heading: t('outreachHeading'),
      sub: t('outreachSub'),
      intro: t('outreachIntro'),
      value: settings.data.outreachRollout,
      locked: locked ? LOCKED.outreach : [],
      key: 'outreachRollout' as const,
    },
    {
      name: 'gmail-rollout',
      heading: t('gmailHeading'),
      sub: t('gmailSub'),
      intro: t('gmailIntro'),
      value: settings.data.gmailSendRollout,
      locked: locked ? LOCKED.gmail : [],
      key: 'gmailSendRollout' as const,
    },
  ];

  return (
    <div className="space-y-4">
      <section
        aria-label={t('tableLabel')}
        className="overflow-hidden rounded-lg border border-slate-200 bg-white"
      >
        <div
          aria-hidden="true"
          className={`${GRID} hidden bg-slate-50 px-4 py-2 text-xs font-bold tracking-wide text-slate-600 uppercase sm:grid`}
        >
          <span>{t('who')}</span>
          {STEPS.map((id) => (
            <Tip text={t(`stepTip.${id}`)} key={id}>
              <span className="text-center">{t(`stepShort.${id}`)}</span>
            </Tip>
          ))}
        </div>
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {rows.map((row) => (
            <RolloutRow
              key={row.name}
              name={row.name}
              heading={row.heading}
              sub={row.sub}
              intro={row.intro}
              value={row.value}
              locked={row.locked}
              busy={update.isPending}
              onChange={(id) => {
                update.mutate({ [row.key]: id });
              }}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 bg-slate-50 px-4 py-2">
          <GmailSendCounts />
          <span className="flex-1" />
          <span aria-live="polite" className="text-xs text-slate-600">
            {update.isSuccess ? t('saved') : t('saves')}
          </span>
        </div>
      </section>

      <section
        aria-labelledby="people-allowlist-heading"
        className="overflow-hidden rounded-lg border border-slate-200 bg-white"
      >
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
          <h2 id="people-allowlist-heading" className="text-base font-semibold text-slate-900">
            {t('allowlistHeading')}
          </h2>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
            {t('count', { count: chosen.length, max: ALLOWLIST_MAX })}
          </span>
          <span className="flex-1" />
          {others.some((u) => !u.peopleAllowed) && (
            <label className="flex items-center gap-2 text-xs text-slate-600">
              {t('find')}
              <input
                type="search"
                value={find}
                maxLength={100}
                placeholder={t('findPlaceholder')}
                onChange={(event) => {
                  setFind(event.target.value);
                }}
                className="w-52 rounded-md border border-slate-300 px-2 py-1 text-sm"
              />
            </label>
          )}
        </div>
        <p className="px-4 pb-2 text-xs text-slate-600">
          {rollout === 'ALLOWLIST' ? t('allowlistActive') : t('allowlistInactive')}
          {full && <span className="ml-2 font-semibold text-slate-800">{t('full')}</span>}
        </p>
        {others.length === 0 ? (
          <p className="px-4 pb-3 text-sm text-slate-500">{t('noUsers')}</p>
        ) : (
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {shown.map((user) => (
              <li
                key={user.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2 text-sm"
              >
                <span className="font-medium text-slate-900">{user.name}</span>
                <span className="min-w-0 truncate text-xs text-slate-600">{user.email}</span>
                <span className="flex-1" />
                {user.peopleAllowed && user.peopleAllowedAt && (
                  <span className="text-xs text-slate-500">
                    {addedLine(user.peopleAllowedAt, user.peopleAllowedByName)}
                  </span>
                )}
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${user.peopleAllowed ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}
                >
                  {user.peopleAllowed ? t('allowed') : t('notAllowed')}
                </span>
                <TipButton
                  tip={
                    user.peopleAllowed
                      ? t('removeTip', { name: user.name })
                      : full
                        ? t('full')
                        : t('allowTip', { name: user.name })
                  }
                  tone={user.peopleAllowed ? 'no' : 'yes'}
                  disabled={allow.isPending || (full && !user.peopleAllowed)}
                  onClick={() => {
                    allow.mutate({ userId: user.id, allowed: !user.peopleAllowed });
                  }}
                >
                  <Icon icon={user.peopleAllowed ? X : Check} size="xs" />
                </TipButton>
              </li>
            ))}
          </ul>
        )}
        {matches.length > SHOW_OTHERS && (
          <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-600">
            {t('more', { count: matches.length - SHOW_OTHERS })}
          </p>
        )}
        <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">{t('privacy')}</p>
      </section>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(error)}
        </p>
      )}
    </div>
  );
}
