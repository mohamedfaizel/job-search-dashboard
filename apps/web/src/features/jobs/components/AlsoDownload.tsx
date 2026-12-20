import { useTranslations } from 'next-intl';
import { Tip } from '../../../components/Tip';

/** The tick box that sits above a Copy prompt button. */
export function AlsoDownload({
  on,
  onChange,
  hint,
  label,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  /** The tooltip: what gets downloaded here. */
  hint?: string;
  /** The box's words, when they differ from "Also download resume + cover letter (PDF)". */
  label?: string;
}) {
  const t = useTranslations('Jobs.download');
  return (
    <Tip text={hint ?? t('alsoHint')}>
      <label className="flex w-fit items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            onChange(e.target.checked);
          }}
          className="h-4 w-4 rounded border-slate-300 accent-brand-600"
        />
        {label ?? t('also')}
      </label>
    </Tip>
  );
}
