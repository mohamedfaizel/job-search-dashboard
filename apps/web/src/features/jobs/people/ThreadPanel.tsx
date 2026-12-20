import type { JobContact, OutreachChannel, OutreachPurpose } from '@jobsearch/data';
import {
  daysSince,
  firstOutreachChannel as firstChannel,
  firstOutreachPurpose,
  OUTREACH_CHANNELS as CHANNELS,
  OUTREACH_PURPOSE_CHANNELS as PURPOSE_CHANNELS,
  OUTREACH_PURPOSES as PURPOSES,
  OUTREACH_RELATION_MAX as MAX_RELATION,
  useStartOutreach,
} from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import type { SubmitEvent } from 'react';
import { useState } from 'react';
import { InfoTip } from '../../../components/InfoTip';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { ThreadView } from './ThreadView';

const PRIMARY =
  'inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50';

/**
 * Starting a message: the kind, the channel and, for a referral, your own line on how you know
 * them (D8). Kinds and channels that don't fit are greyed with a reason. Starting the same kind
 * again opens the message you already have (one per person, job and kind).
 */
function StartForm({
  jobId,
  contact,
  onStarted,
  onBack,
}: {
  jobId: string;
  contact: JobContact;
  onStarted: (threadId: number, existing: boolean) => void;
  onBack: () => void;
}) {
  const t = useTranslations('Jobs.people.outreach');
  const errorText = useErrorText();
  const start = useStartOutreach();
  const hasEmail = contact.email !== null;
  const initial = firstOutreachPurpose(contact);
  const [purpose, setPurpose] = useState<OutreachPurpose>(initial);
  const [channel, setChannel] = useState<OutreachChannel>(firstChannel(initial, hasEmail));
  const [language, setLanguage] = useState('');
  const [relation, setRelation] = useState('');
  const needsRelation = purpose === 'REFERRAL_REQUEST';
  // A soft warning when you wrote to them about another job lately (W6): never a block.
  const recent = contact.wroteRecently;
  const [writeAnyway, setWriteAnyway] = useState(false);
  const warned = recent !== null && !writeAnyway;
  const canStart = !warned && (!needsRelation || relation.trim().length > 0);

  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    start.mutate(
      {
        jobId,
        contactId: contact.id,
        purpose,
        channel,
        language: language || undefined,
        relationNote: needsRelation ? relation.trim() : undefined,
      },
      {
        onSuccess: (res) => {
          onStarted(res.thread.id, res.existing);
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="text-sm text-slate-600 hover:text-slate-900"
      >
        ← {t('back')}
      </button>
      <h3 className="text-base font-semibold text-slate-900">
        {t('startHeading', { name: contact.name })}
      </h3>
      {recent && warned && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900"
        >
          <p className="flex-1">
            {t('wroteRecently', {
              name: contact.name,
              days: daysSince(recent.sentAt),
              job: recent.jobTitle,
            })}
          </p>
          <Tip text={t('writeAnywayTip')}>
            <button
              type="button"
              className="rounded-md border border-amber-400 bg-white px-2.5 py-1 text-xs font-medium hover:bg-amber-100"
              onClick={() => {
                setWriteAnyway(true);
              }}
            >
              {t('writeAnyway')}
            </button>
          </Tip>
        </div>
      )}

      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {t('kind')}
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {PURPOSES.map((id) => (
            <label
              key={id}
              data-tip={t(`purposeTip.${id}`)}
              className={`grid cursor-pointer grid-cols-[auto_1fr] gap-x-2 rounded-lg border p-2.5 text-sm ${
                purpose === id ? 'border-amber-400 bg-amber-50' : 'border-slate-200'
              }`}
            >
              <input
                type="radio"
                name="outreach-purpose"
                checked={purpose === id}
                onChange={() => {
                  setPurpose(id);
                  if (!PURPOSE_CHANNELS[id].includes(channel)) {
                    setChannel(firstChannel(id, hasEmail));
                  }
                }}
                className="row-span-2 mt-0.5"
              />
              <span className="font-medium text-slate-900">{t(`purpose.${id}`)}</span>
              <span className="text-xs text-slate-600">{t(`purposeTip.${id}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {needsRelation && (
        <label className="block space-y-1 text-sm">
          <span className="font-medium text-slate-900">
            {t('relationLabel', { name: contact.name })}
          </span>
          <span className="block text-xs text-slate-600">{t('relationHint')}</span>
          <textarea
            value={relation}
            maxLength={MAX_RELATION}
            rows={2}
            required
            onChange={(e) => {
              setRelation(e.target.value);
            }}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-slate-900 focus:outline-none"
          />
          <span className="block text-right text-xs text-slate-500">
            {t('chars', { count: relation.length, max: MAX_RELATION })}
          </span>
        </label>
      )}

      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {t('channelLabel')}
        </legend>
        <div className="flex flex-wrap gap-2">
          {CHANNELS.map((id) => {
            const fits = PURPOSE_CHANNELS[purpose].includes(id);
            const noEmail = id === 'EMAIL' && !hasEmail;
            const why = !fits
              ? t('notForKindTip')
              : noEmail
                ? t('noEmailTip')
                : t(`channelTip.${id}`);
            return (
              <Tip text={why} key={id}>
                <label
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm ${
                    channel === id ? 'border-amber-400 bg-amber-50' : 'border-slate-200'
                  } ${!fits || noEmail ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
                >
                  <input
                    type="radio"
                    name="outreach-channel"
                    checked={channel === id}
                    disabled={!fits || noEmail}
                    onChange={() => {
                      setChannel(id);
                    }}
                  />
                  {t(`channel.${id}`)}
                </label>
              </Tip>
            );
          })}
          <InfoTip label={t('channelLabel')} text={t('neverSends')} />
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-xs text-slate-600">
        {t('language')}
        <select
          value={language}
          onChange={(e) => {
            setLanguage(e.target.value);
          }}
          className="h-8 rounded-md border border-slate-300 bg-white px-1.5 text-xs"
        >
          <option value="">—</option>
          <option value="en">English</option>
          <option value="de">Deutsch</option>
        </select>
      </label>

      {start.error && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(start.error)}
        </p>
      )}
      <Tip text={t('startTip')}>
        <button type="submit" className={PRIMARY} disabled={!canStart || start.isPending}>
          {t('start')}
        </button>
      </Tip>
      <p className="text-xs text-slate-500">{t('neverSends')}</p>
    </form>
  );
}

/**
 * A saved message to one person about this job (Outreach). Opens the message you picked, or
 * starts a new one. The app never sends anything.
 */
export function ThreadPanel({
  jobId,
  contact,
  threadId,
  onBack,
}: {
  jobId: string;
  contact: JobContact;
  threadId: number | null;
  onBack: () => void;
}) {
  const t = useTranslations('Jobs.people.outreach');
  const [opened, setOpened] = useState<{ id: number; existing: boolean } | null>(
    threadId === null ? null : { id: threadId, existing: false },
  );
  if (!opened) {
    return (
      <StartForm
        jobId={jobId}
        contact={contact}
        onBack={onBack}
        onStarted={(id, existing) => {
          setOpened({ id, existing });
        }}
      />
    );
  }
  return (
    <div className="space-y-3">
      {opened.existing && (
        <p
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900"
        >
          {t('existing')}
        </p>
      )}
      <ThreadView threadId={opened.id} contact={contact} onBack={onBack} />
    </div>
  );
}
