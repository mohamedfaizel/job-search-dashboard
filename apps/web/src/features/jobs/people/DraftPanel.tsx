import type { JobContact } from '@jobsearch/data';
import { useImproveOutreachDraft, useMarkOutreachSent, useOutreachDraft } from '@jobsearch/data';
import { Check, Undo2 } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Icon } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { CopyButton } from '../components/CopyButton';

const BUTTON =
  'inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const FIELD =
  'w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-slate-900 focus:outline-none';

/** What you edit: starts as the template and becomes the AI's draft after "Improve". */
interface Text {
  subject: string;
  body: string;
}

/** The email with the source line, the way it is copied and opened in your mail app. */
function fullText(text: Text, sourceLine: string): string {
  return `${text.body}\n\n--\n${sourceLine}`;
}

/**
 * A message to one person about this job. The app never sends it: you copy it or open your own
 * mail app, then tick "I sent it". The line about where their details came from (GDPR Art. 14)
 * is always added.
 */
export function DraftPanel({
  jobId,
  contact,
  onBack,
}: {
  jobId: string;
  contact: JobContact;
  onBack: () => void;
}) {
  const t = useTranslations('Jobs.people.draft');
  const format = useFormatter();
  const errorText = useErrorText();
  const [language, setLanguage] = useState<string | undefined>(undefined);
  const input = { jobId, contactId: contact.id, language };
  const query = useOutreachDraft(input);
  const improve = useImproveOutreachDraft();
  const mark = useMarkOutreachSent();
  // Your edits, per language; empty until you change something (then the template is replaced).
  const [edited, setEdited] = useState<Record<string, Text>>({});
  const [removed, setRemoved] = useState<string[]>([]);
  const [sentAt, setSentAt] = useState<string | null | undefined>(undefined);
  // Uses of "Improve" left today: from the last improve, else from the draft.
  const [aiLeft, setAiLeft] = useState<number | undefined>(undefined);

  const back = (
    <button type="button" onClick={onBack} className="text-sm text-slate-600 hover:text-slate-900">
      ← {t('back')}
    </button>
  );
  if (query.isPending) {
    return (
      <div className="space-y-3">
        {back}
        <p className="text-sm text-slate-500">{t('loading')}</p>
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="space-y-3">
        {back}
        <p role="alert" className="text-sm text-red-700">
          {errorText(query.error)}
        </p>
      </div>
    );
  }
  const draft = query.data;
  const left = aiLeft ?? draft.aiLeftToday;
  const lang = draft.language;
  const text = edited[lang] ?? { subject: draft.subject, body: draft.body };
  const edit = (next: Partial<Text>) => {
    setEdited({ ...edited, [lang]: { ...text, ...next } });
  };
  const sent = sentAt === undefined ? draft.sentAt : sentAt;
  const mailto = draft.to
    ? `mailto:${draft.to}?subject=${encodeURIComponent(text.subject)}&body=${encodeURIComponent(
        fullText(text, draft.sourceLine),
      )}`
    : null;

  return (
    <div className="space-y-3">
      {back}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-slate-900">
          {t('heading', { name: contact.name })}
        </h3>
        <InfoTip label={t('uwgLabel')} text={t('uwgTip')} />
        <span className="flex-1" />
        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          {t('language')}
          <select
            value={lang}
            onChange={(e) => {
              setLanguage(e.target.value);
              setRemoved([]);
            }}
            className="h-8 rounded-md border border-slate-300 bg-white px-1.5 text-xs"
          >
            <option value="en">English</option>
            <option value="de">Deutsch</option>
          </select>
        </label>
      </div>

      <p className="text-sm text-slate-700">
        <span className="text-slate-500">{t('to')}</span>{' '}
        {draft.to ? (
          <span className={draft.emailBounced ? 'text-red-800 line-through' : ''}>{draft.to}</span>
        ) : (
          <span className="text-slate-500">{t('noEmail')}</span>
        )}
      </p>
      {draft.emailBounced && (
        <p role="alert" className="text-xs text-red-700">
          {t('bounced')}
        </p>
      )}

      <label className="block space-y-1 text-xs text-slate-600">
        <span>{t('subject')}</span>
        <input
          value={text.subject}
          onChange={(e) => {
            edit({ subject: e.target.value });
          }}
          className={FIELD}
        />
      </label>
      <label className="block space-y-1 text-xs text-slate-600">
        <span>{t('body')}</span>
        <textarea
          value={text.body}
          rows={11}
          onChange={(e) => {
            edit({ body: e.target.value });
          }}
          className={FIELD}
        />
      </label>
      <div className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
        <p className="mb-1 flex items-center gap-1 font-medium text-slate-800">
          {t('art14')} <InfoTip label={t('art14')} text={t('art14Tip')} />
        </p>
        <p>{draft.sourceLine}</p>
      </div>

      {removed.length > 0 && (
        <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs">
          <p className="font-medium text-amber-900">{t('removed')}</p>
          <ul className="mt-1 list-disc pl-4 text-amber-900">
            {removed.map((sentence) => (
              <li key={sentence}>{sentence}</li>
            ))}
          </ul>
        </div>
      )}
      {(improve.error ?? mark.error) && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(improve.error ?? mark.error)}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={`${text.subject}\n\n${fullText(text, draft.sourceLine)}`} />
        {mailto && (
          <Tip text={t('openMailTip')}>
            <a href={mailto} className={BUTTON}>
              {t('openMail')}
            </a>
          </Tip>
        )}
        <Tip text={t('improveTip')}>
          <button
            type="button"
            className={BUTTON}
            disabled={improve.isPending || left === 0}
            onClick={() => {
              improve.mutate(input, {
                onSuccess: (better) => {
                  setEdited({ ...edited, [lang]: { subject: better.subject, body: better.body } });
                  setRemoved(better.removed);
                  setAiLeft(better.aiLeftToday);
                },
              });
            }}
          >
            {improve.isPending ? t('improving') : t('improve')}
          </button>
        </Tip>
        <Tip text={t('aiLeftTip')}>
          <span className="text-xs text-slate-500">
            {t('aiLeft', { left, limit: draft.aiDailyLimit })}
          </span>
        </Tip>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 text-sm">
        {sent ? (
          <>
            <span className="text-emerald-700">
              <Icon icon={Check} size="xs" inline />
              {t('sentOn', { date: format.dateTime(new Date(sent), { dateStyle: 'medium' }) })}
            </span>
            <TipButton
              tip={t('undoSent')}
              tone="plain"
              disabled={mark.isPending}
              onClick={() => {
                mark.mutate({ input, sent: false }, { onSuccess: setSentAt });
              }}
            >
              <Icon icon={Undo2} />
            </TipButton>
          </>
        ) : (
          <>
            <TipButton
              tip={t('iSentTip')}
              tone="yes"
              disabled={mark.isPending}
              onClick={() => {
                mark.mutate({ input, sent: true }, { onSuccess: setSentAt });
              }}
            >
              <Icon icon={Check} />
            </TipButton>
            <span className="text-slate-700">{t('iSent')}</span>
          </>
        )}
      </div>
      <details className="text-xs text-slate-600">
        <summary className="cursor-pointer">{t('facts')}</summary>
        <ul className="mt-1 list-disc pl-4">
          {draft.facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      </details>
      <p className="text-xs text-slate-500">{t('neverSends')}</p>
    </div>
  );
}
