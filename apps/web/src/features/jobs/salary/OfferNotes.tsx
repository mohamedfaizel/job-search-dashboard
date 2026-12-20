import type { Job, OfferNote } from '@jobsearch/data';
import {
  money,
  parseAmount,
  useOfferNote,
  useRewriteOfferNotes,
  useSetOfferAmount,
} from '@jobsearch/data';
import { Check, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { CopyButton } from '../components/CopyButton';

const PLACE_TONE: Record<NonNullable<OfferNote['place']>, string> = {
  LOW: 'bg-red-50 text-red-800 ring-red-200',
  BELOW_MIDDLE: 'bg-amber-50 text-amber-900 ring-amber-200',
  ABOVE_MIDDLE: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  HIGH: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
};

/**
 * Offer helper, on top of the Salary tab while the job is at Offer: the notes the app wrote when
 * it moved there (your AI key, or free tips), the amount they offered and where it sits in the
 * market. "Write again" makes new notes, for example after you saved an AI key.
 */
export function OfferNotes({ job, currency }: { job: Job; currency: string }) {
  const t = useTranslations('Jobs.offer');
  const errorText = useErrorText();
  const note = useOfferNote(job.id);
  const setAmount = useSetOfferAmount(job.id);
  const rewrite = useRewriteOfferNotes(job.id);
  const [text, setText] = useState<string | null>(null);
  const language = job.language === 'de' ? 'de' : 'en';

  if (note.error) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {errorText(note.error)}
      </p>
    );
  }
  if (!note.data) {
    return (
      <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-slate-800">
        {t('writing')}
      </p>
    );
  }
  const data = note.data;
  const typed = text ?? (data.offerAmount === null ? '' : String(data.offerAmount));
  const amount = parseAmount(typed);
  const error = setAmount.error ?? rewrite.error;

  return (
    <section
      aria-labelledby="offer-notes"
      className="space-y-3 rounded-lg border border-amber-300 bg-amber-50/60 p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="offer-notes" className="flex-1 text-sm font-semibold text-slate-900">
          {t('title')}
        </h3>
        <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-semibold text-amber-300">
          {data.aiWritten ? t('byAi') : t('free')}
        </span>
        <TipButton
          tip={t('rewrite')}
          tone="plain"
          icon={RefreshCw}
          disabled={rewrite.isPending}
          onClick={() => {
            rewrite.mutate();
          }}
        />
        <CopyButton text={data.notes} />
      </div>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setAmount.mutate(typed.trim() === '' ? null : amount);
        }}
      >
        <label className="space-y-1 text-sm text-slate-700">
          <span className="block">{t('amountLabel', { currency })}</span>
          <input
            inputMode="numeric"
            value={typed}
            onChange={(e) => {
              setText(e.target.value);
            }}
            className="h-9 w-36 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
          />
        </label>
        <Tip text={t('saveTip')}>
          <button
            type="submit"
            disabled={setAmount.isPending || (typed.trim() !== '' && amount === null)}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-slate-900 px-3 text-sm font-semibold text-amber-300 disabled:opacity-50"
          >
            <Icon icon={Check} size="xs" />
            {t('save')}
          </button>
        </Tip>
        {data.place && data.offerAmount !== null && (
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${PLACE_TONE[data.place]}`}
          >
            {t(`place.${data.place}`, { amount: money(data.offerAmount, currency, language) })}
          </span>
        )}
      </form>
      <div className="max-h-96 overflow-y-auto rounded-md bg-white p-3 text-sm whitespace-pre-wrap text-slate-800 ring-1 ring-slate-200">
        {data.notes}
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(error)}
        </p>
      )}
    </section>
  );
}
