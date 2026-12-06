'use client';

import type { PeopleRollout } from '@jobsearch/data';
import {
  useAdminUsers,
  useAppSettings,
  useSetPeopleAllowed,
  useUpdateAppSettings,
} from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';

const STEPS: PeopleRollout[] = ['OFF', 'ADMINS', 'ALLOWLIST', 'EVERYONE'];

/** One of the four steps (off, admins, admins and ticked accounts, everyone), as radio cards. */
function RolloutChoice({
  name,
  heading,
  intro,
  value,
  busy,
  saved,
  onChange,
}: {
  name: string;
  heading: string;
  intro: string;
  value: PeopleRollout;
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
          {STEPS.map((id) => (
            <label
              key={id}
              htmlFor={`${name}-${id}`}
              className={`grid grid-cols-[auto_1fr] gap-x-2.5 rounded-lg border p-3 text-sm ${
                value === id ? 'border-amber-400 bg-amber-50' : 'border-slate-200'
              }`}
            >
              <input
                id={`${name}-${id}`}
                type="radio"
                name={name}
                checked={value === id}
                disabled={busy}
                onChange={() => {
                  onChange(id);
                }}
                className="row-span-2 mt-0.5"
              />
              <b className="font-semibold text-slate-900">{t(`step.${id}`)}</b>
              <span className="text-xs text-slate-600">{t(`stepHint.${id}`)}</span>
            </label>
          ))}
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

  return (
    <div className="space-y-4">
      <RolloutChoice
        name="people-rollout"
        heading={t('heading')}
        intro={t('intro')}
        value={rollout}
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
        {others.length === 0 ? (
          <p className="text-sm text-slate-500">{t('noUsers')}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {others.map((user) => (
              <li key={user.id} className="flex items-center gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">{user.name}</p>
                  <p className="truncate text-xs text-slate-600">{user.email}</p>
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
                      : t('allowTip', { name: user.name })
                  }
                  tone={user.peopleAllowed ? 'no' : 'yes'}
                  disabled={allow.isPending}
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
