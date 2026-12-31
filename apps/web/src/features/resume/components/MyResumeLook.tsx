import { useDocumentStyle, useDocumentTemplates, useReadResumeLook } from '@jobsearch/data';
import { Check, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { designChips } from './designChips';

const CHIP =
  'inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-700';

/**
 * Under your master resume: what "My resume" took from it. A PDF shows the colour, font and
 * layout that were read, with ↻ to read it again; a Word file is used as it is; a file with no
 * text to read says Classic is used instead.
 */
export function MyResumeLook() {
  const t = useTranslations('Resume.look');
  const errorText = useErrorText();
  const templates = useDocumentTemplates();
  const style = useDocumentStyle();
  const again = useReadResumeLook();
  const source = templates.data?.myResume.source;
  const design = style.data?.myDesign ?? null;

  if (source === 'unreadable') {
    return (
      <p
        role="status"
        className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
      >
        {t('lookUnreadable')}
      </p>
    );
  }
  if (source === 'word') {
    return (
      <p
        role="status"
        className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
      >
        <Icon icon={Check} size="xs" inline />
        {t('lookWord')}
      </p>
    );
  }
  if (source !== 'pdf' || !design) return null;
  return (
    <div className="space-y-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
      <div className="flex items-start gap-2">
        <p role="status" className="flex-1">
          <Icon icon={Check} size="xs" inline />
          <span className="font-semibold">{t('lookRead')}</span> {t('lookUsed')}
        </p>
        <Tip text={t('lookAgain')}>
          <button
            type="button"
            aria-label={t('lookAgain')}
            disabled={again.isPending}
            onClick={() => {
              again.mutate();
            }}
            className="rounded-md border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Icon icon={RefreshCw} size="xs" className={again.isPending ? 'animate-spin' : ''} />
          </button>
        </Tip>
      </div>
      <ul className="flex flex-wrap gap-1" aria-label={t('myDesignTook')}>
        <li className={CHIP}>
          <span
            aria-hidden
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: `#${design.accent}` }}
          />
          {t('lookColour', { hex: `#${design.accent}` })}
        </li>
        {design.fontName && <li className={CHIP}>{design.fontName}</li>}
        {designChips(design, t).map((chip) => (
          <li key={chip} className={CHIP}>
            {chip}
          </li>
        ))}
      </ul>
      {design.twoColumns && <p className="text-amber-900">{t('myDesignTwoColumns')}</p>}
      {again.isError && (
        <p role="alert" className="text-red-700">
          {errorText(again.error)}
        </p>
      )}
    </div>
  );
}
