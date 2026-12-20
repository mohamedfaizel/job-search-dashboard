import type { LinkedInPerson, useFindPeopleOnLinkedIn } from '@jobsearch/data';
import { useAddFromSearch, useLinkedInSearchUsage, useMyApiKeys } from '@jobsearch/data';
import { Check, X, Zap } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ErrorGuide, GuideTip } from '../../../components/GuideTip';
import { Hint } from '../../../components/Hint';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';

/** The list shows this many people at first; "Show all" opens the rest. */
const FIRST = 5;

type Find = ReturnType<typeof useFindPeopleOnLinkedIn>;

/** True once you saved a Brave Search key in Settings › API keys. */
export function useHasBraveKey(): boolean {
  const keys = useMyApiKeys();
  return keys.data?.some((key) => key.kind === 'BRAVE') === true;
}

/**
 * "Find automatically": the gold button in "Not the right people?". Without a Brave key it is
 * greyed out and says where to add one.
 */
export function FindButton({ find, hasKey }: { find: Find; hasKey: boolean }) {
  const t = useTranslations('Jobs.people.yourself');
  const button = (
    <button
      type="button"
      aria-label={`${t('auto')}: ${hasKey ? t('autoTip') : t('autoNoKey')}`}
      disabled={!hasKey || find.isPending}
      onClick={() => {
        find.mutate();
      }}
      className="inline-flex h-8 items-center gap-1 rounded-md bg-amber-400 px-2.5 text-xs font-semibold text-slate-900 hover:bg-amber-300 disabled:opacity-45"
    >
      <Icon icon={Zap} size="xs" inline />
      {find.isPending ? t('searchingAuto') : t('auto')}
    </button>
  );
  // Without a key the guide ⓘ under the button (NoKeyNote) shows the steps and the links.
  return <Hint tip={hasKey ? t('autoTip') : t('autoNoKey')}>{button}</Hint>;
}

/** "Add a Brave key in Settings › API keys", shown under the greyed button. */
export function NoKeyNote() {
  const t = useTranslations('Jobs.people.yourself');
  return (
    <div className="text-xs text-slate-600">
      {t('autoNoKey')} <GuideTip id="braveKey" label={t('addKey')} />
    </div>
  );
}

/**
 * What Brave found: shown once, never saved. ✓ adds the person to this job as added by you,
 * with the profile link; ✕ hides them until you search again.
 */
export function LinkedInResults({ jobId, find }: { jobId: string; find: Find }) {
  const t = useTranslations('Jobs.people.yourself');
  const tr = useTranslations('Jobs.people.role');
  const errorText = useErrorText();
  const usage = useLinkedInSearchUsage();
  const add = useAddFromSearch(jobId);
  // Names you ticked or skipped in this answer; a new search starts a new answer.
  const [done, setDone] = useState<{ answer: unknown; names: ReadonlySet<string> }>({
    answer: null,
    names: new Set(),
  });
  const [all, setAll] = useState(false);
  const answer = find.data;
  const names = done.answer === answer ? done.names : new Set<string>();
  const hide = (person: LinkedInPerson) => {
    setDone({ answer, names: new Set([...names, person.url]) });
  };

  const counter = usage.data && (
    <span className="font-semibold whitespace-nowrap">
      {t('today', { used: usage.data.limit - usage.data.left, limit: usage.data.limit })}
    </span>
  );

  if (find.isError) {
    return <ErrorGuide error={find.error} text={errorText(find.error)} />;
  }
  if (!answer) return null;
  const people = answer.people.filter((p) => !names.has(p.url));
  if (answer.people.length === 0) {
    return (
      <section className="space-y-1 rounded-xl border border-slate-200 p-3 text-sm">
        <p className="font-semibold text-slate-900">{t('noneTitle')}</p>
        <p className="text-xs text-slate-600">{t('noneText')}</p>
        <p className="text-xs text-slate-500">{counter}</p>
      </section>
    );
  }
  const shown = all ? people : people.slice(0, FIRST);
  return (
    <section
      aria-label={t('foundTitle', { count: people.length })}
      className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm"
    >
      <p className="font-semibold text-slate-900">
        {t('foundTitle', { count: people.length })}{' '}
        <span className="text-xs font-normal text-slate-500">· {t('fromResults')}</span>
      </p>
      <ul className="divide-y divide-slate-100">
        {shown.map((person) => (
          <li key={person.url} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-900">
                {person.name}{' '}
                {person.roleKind !== 'OTHER' && (
                  <span className="ml-1 rounded-full bg-slate-900 px-2 py-0.5 text-[11px] font-normal text-white">
                    {tr(person.roleKind)}
                  </span>
                )}
              </p>
              {person.title && <p className="text-xs text-slate-600">{person.title}</p>}
              <Tip text={t('openProfile')}>
                <a
                  href={person.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs break-all text-blue-700 underline"
                >
                  {person.url.replace(/^https:\/\/(www\.)?/, '')}
                </a>
              </Tip>
            </div>
            <TipButton
              tip={t('addOne')}
              tone="yes"
              disabled={add.isPending}
              onClick={() => {
                void add.add(person, t('savedNote')).then(() => {
                  hide(person);
                });
              }}
            >
              <Icon icon={Check} />
            </TipButton>
            <TipButton
              tip={t('skipOne')}
              tone="no"
              onClick={() => {
                hide(person);
              }}
            >
              <Icon icon={X} />
            </TipButton>
          </li>
        ))}
      </ul>
      {!all && people.length > FIRST && (
        <button
          type="button"
          className="text-xs font-medium text-slate-700 underline"
          onClick={() => {
            setAll(true);
          }}
        >
          {t('showAll', { count: people.length })}
        </button>
      )}
      {add.isError && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(add.error)}
        </p>
      )}
      <p className="rounded-md bg-slate-50 p-2 text-xs text-slate-600">
        {t('listNote')} {counter && <>· {counter}</>}
      </p>
    </section>
  );
}
