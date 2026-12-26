'use client';

import { styleInputOf, useDocumentStyle, useUpdateDocumentStyle } from '@jobsearch/data';
import { Check, Palette } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';

/**
 * The last set-up step of your resume: pick one design. Until you do, this card sits above the
 * resume and the design and font lists in the bar above change the PDF next to it. "Use this
 * design" saves the look as it is now, so every Apply kit uses it and the Apply tab shows no
 * design list. It is gone once you have picked (any change of the look also counts).
 */
export function PickDesign() {
  const t = useTranslations('Resume.pick');
  const errorText = useErrorText();
  const style = useDocumentStyle();
  const save = useUpdateDocumentStyle();
  if (!style.data || style.data.picked) return null;
  const current = style.data;
  return (
    <section
      aria-labelledby="pick-design"
      className="flex flex-wrap items-center gap-3 rounded-lg border-2 border-brand-400 bg-white px-3 py-2"
    >
      <span
        aria-hidden
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black text-brand-400"
      >
        <Icon icon={Palette} size="xs" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="pick-design" className="text-sm font-semibold text-slate-900">
          {t('title')}
        </h2>
        <p className="text-xs text-slate-600">{t('hint')}</p>
        {save.isError && (
          <p role="alert" className="text-xs text-red-700">
            {errorText(save.error)}
          </p>
        )}
      </div>
      <Tip text={t('useTip')}>
        <button
          type="button"
          disabled={save.isPending}
          onClick={() => {
            save.mutate(styleInputOf(current));
          }}
          className="inline-flex items-center gap-1 rounded-md border border-amber-500 bg-brand-400 px-3 py-1.5 text-sm font-semibold text-black hover:bg-brand-300 disabled:opacity-60"
        >
          <Icon icon={Check} size="xs" />
          {save.isPending ? t('saving') : t('use')}
        </button>
      </Tip>
    </section>
  );
}
