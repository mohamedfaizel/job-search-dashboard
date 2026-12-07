'use client';

import type { PeopleRollout } from '@jobsearch/data';
import {
  useAdminUsers,
  useAppSettings,
  useSetPeopleAllowed,
  useUpdateAppSettings,
} from '@jobsearch/data';
import { useFormatter, useTranslations } from 'next-intl';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';

const STEPS: PeopleRollout[] = ['OFF', 'ADMINS', 'ALLOWLIST', 'EVERYONE'];
/** The most accounts the chosen list can hold (the server refuses the 11th). */
const ALLOWLIST_MAX = 10;
/** Steps the server refuses until the owner sets PEOPLE_EVERYONE_UNLOCKED (same rule as the API). */
const LOCKED: Record<'people' | 'outreach', PeopleRollout[]> = {
  people: ['EVERYONE'],
  outreach: ['ALLOWLIST', 'EVERYONE'],
};

/** One of the four steps (off, admins, admins and ticked accounts, everyone), as radio cards. */
function RolloutChoice({
  name,
  heading,
  intro,
  value,
  locked,
  busy,
  saved,
  onChange,
}: {
  name: string;
  heading: string;
  intro: string;
  value: PeopleRollout;
  /** Steps shown greyed out with "Locked for now". */
  locked: PeopleRollout[];
  busy: boolean;
  saved: boolean;
  onChange: (id: PeopleRollout) => void;
}) {
  const t = useTranslations('Admin.people');
  return (
    <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
      <fieldset className="space-y-3">
        <legend className="text-base font-semibold text-slate-900">{heading}</legend>
        <p className="text-sm text-slate-600">{intro}</p>
        <div className="grid gap-3 md:grid-cols-2">
          {STEPS.map((id) => {
            const isLocked = locked.includes(id);
            return (
              <label
                key={id}
                htmlFor={`${name}-${id}`}
                title={isLocked ? t('lockedTip') : undefined}
                className={`grid grid-cols-[auto_1fr] gap-x-2.5 rounded-lg border p-3 text-sm ${
                  value === id ? 'border-amber-400 bg-amber-50' : 'border-slate-200'
                } ${isLocked ? 'cursor-not-allowed opacity-60' : ''}`}
              >
                <input
                  id={`${name}-${id}`}
                  type="radio"
                  name={name}
                  checked={value === id}
                  disabled={busy || isLocked}
                  onChange={() => {
                    onChange(id);
                  }}
                  className="row-span-2 mt-0.5"
                />
                <b className="font-semibold text-slate-900">
                  {t(`step.${id}`)}
                  {isLocked && (
                    <span className="ml-2 text-xs font-medium text-slate-500">
                      🔒 {t('locked')}
                    </span>
                  )}
                </b>
                <span className="text-xs text-slate-600">{t(`stepHint.${id}`)}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <p aria-live="polite" className="text-xs text-slate-600">
        {saved ? t('saved') : t('saves')}
      </p>
    </section>
  );
}

/**
 * Admin › People: who can use People Intelligence, and separately who can save messages and get
 * follow-up reminders (Outreach, D1). It starts with admins only; then admins and
 * the accounts ticked here; then everyone, after the owner approves. Each change works at once.
 * Outreach also needs People: someone without People never sees it.
 */
export function PeopleRolloutPanel({ meId }: { meId: number }) {
  const t = useTranslations('Admin.people');
  const format = useFormatter();
  const errorText = useErrorText();
  const settings = useAppSettings();
  const update = useUpdateAppSettings();
  const users = useAdminUsers();
  const allow = useSetPeopleAllowed();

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
  const chosen = others.filter((u) => u.peopleAllowed).length;
  const full = chosen >= ALLOWLIST_MAX;
  // "Added by Anna, 7 Dec 2026": who ticked the account and when (the account's own record).
  const addedLine = (at: string, by: string | null) => {
    const date = format.dateTime(new Date(at), { day: 'numeric', month: 'short', year: 'numeric' });
    return by ? t('addedBy', { name: by, date }) : t('added', { date });
  };

  return (
    <div className="space-y-4">
      <RolloutChoice
        name="people-rollout"
        heading={t('heading')}
        intro={t('intro')}
        value={rollout}
        locked={locked ? LOCKED.people : []}
        busy={update.isPending}
        saved={update.isSuccess && update.variables.peopleRollout !== undefined}
        onChange={(id) => {
          update.mutate({ peopleRollout: id });
        }}
      />
      <RolloutChoice
        name="outreach-rollout"
        heading={t('outreachHeading')}
        intro={t('outreachIntro')}
        value={settings.data.outreachRollout}
        locked={locked ? LOCKED.outreach : []}
        busy={update.isPending}
        saved={update.isSuccess && update.variables.outreachRollout !== undefined}
        onChange={(id) => {
          update.mutate({ outreachRollout: id });
        }}
      />

      <section
        aria-labelledby="people-allowlist-heading"
        className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 sm:p-5"
      >
        <h2 id="people-allowlist-heading" className="text-base font-semibold text-slate-900">
          {t('allowlistHeading')}
        </h2>
        <p className="text-sm text-slate-600">
          {rollout === 'ALLOWLIST' ? t('allowlistActive') : t('allowlistInactive')}
        </p>
        <p className="text-sm font-medium text-slate-900">
          {t('count', { count: chosen, max: ALLOWLIST_MAX })}
          {full && <span className="ml-2 font-normal text-slate-600">{t('full')}</span>}
        </p>
        {others.length === 0 ? (
          <p className="text-sm text-slate-500">{t('noUsers')}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {others.map((user) => (
              <li key={user.id} className="flex items-center gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">{user.name}</p>
                  <p className="truncate text-xs text-slate-600">{user.email}</p>
                  {user.peopleAllowed && user.peopleAllowedAt && (
                    <p className="truncate text-xs text-slate-500">
                      {addedLine(user.peopleAllowedAt, user.peopleAllowedByName)}
                    </p>
                  )}
                </div>
                <span
                  className={`text-xs font-medium ${user.peopleAllowed ? 'text-emerald-700' : 'text-slate-500'}`}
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
                  {user.peopleAllowed ? '✕' : '✓'}
                </TipButton>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-slate-500">{t('privacy')}</p>
      </section>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(error)}
        </p>
      )}
    </div>
  );
}
