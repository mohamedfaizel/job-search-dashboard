import { chipsOf, searchOf } from '@jobsearch/data';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useCallback, useRef, useState } from 'react';
import { useDismiss } from '../lib/use-dismiss';
import { Icon } from './Icon';
import { Tip } from './Tip';

interface Props {
  /** The words as one comma list: "frontend, react". */
  value: string;
  onChange: (value: string) => void;
  id?: string;
  /** The input's name, when no <label> points at `id`. */
  label?: string;
  placeholder?: string;
  /** Shown instead of `placeholder` once there is a chip. */
  morePlaceholder?: string;
  invalid?: boolean;
  /** "search" for a search box (screen readers call it one). */
  type?: 'text' | 'search';
  describedBy?: string | undefined;
  /** Classes for the box (its width, the left padding for an icon). */
  className?: string;
  /** Classes for the input (height, text size). */
  inputClassName?: string;
  /** Things in the box before the chips (an icon) and after the input (a button). */
  before?: ReactNode;
  after?: ReactNode;
  /**
   * Keeps the box one line high: only this many chips show, the rest fold into a "+3" button
   * that lists them all (each with its ✕). So a long list never pushes the page down.
   */
  fold?: number;
}

/**
 * A text box that turns words into chips: press Enter or type a comma. ✕ on a chip, or Backspace
 * in the empty box, takes one off. It still reads and writes one comma list, so forms and filters
 * that used a plain text box keep working; what you are typing is part of that list too.
 */
export function ChipField({
  value,
  onChange,
  id,
  label,
  placeholder,
  morePlaceholder,
  invalid,
  type = 'text',
  describedBy,
  className = '',
  inputClassName = 'py-1.5 text-sm',
  before,
  after,
  fold,
}: Props) {
  const t = useTranslations('Common.chips');
  const box = useRef<HTMLDivElement>(null);
  const [showAll, setShowAll] = useState(false);
  const closeAll = useCallback(() => {
    setShowAll(false);
  }, []);
  useDismiss(showAll, box, closeAll);
  const [chips, setChips] = useState(() => chipsOf(value));
  const [draft, setDraft] = useState('');
  // The list this box last gave out, so a change from outside (a reset) can be told apart.
  const [given, setGiven] = useState(value);

  // Adjusting state while rendering is React's recommended alternative to an effect here.
  if (value !== given) {
    setGiven(value);
    setChips(chipsOf(value));
    setDraft('');
  }

  const update = (nextChips: string[], nextDraft: string) => {
    setChips(nextChips);
    setDraft(nextDraft);
    const next = searchOf([...nextChips, nextDraft]);
    setGiven(next);
    onChange(next);
  };
  const commit = (text: string) => {
    update(chipsOf([...chips, ...chipsOf(text)].join(',')), '');
  };

  const chipView = (chip: string) => (
    <span
      key={chip}
      className="inline-flex max-w-full shrink-0 items-center gap-0.5 rounded-full bg-slate-900 py-0.5 pr-1 pl-2 text-xs font-medium text-white"
    >
      <span className={`truncate ${fold === undefined ? '' : 'max-w-32'}`}>{chip}</span>
      <Tip text={t('remove', { chip })}>
        <button
          type="button"
          aria-label={t('remove', { chip })}
          onClick={() => {
            update(
              chips.filter((c) => c !== chip),
              draft,
            );
          }}
          className="rounded-full p-0.5 text-brand-400 hover:bg-slate-700"
        >
          <Icon icon={X} size="xs" />
        </button>
      </Tip>
    </span>
  );
  const shown = fold === undefined ? chips : chips.slice(0, fold);
  const hidden = chips.length - shown.length;

  return (
    <div
      ref={box}
      className={`relative flex ${fold === undefined ? 'flex-wrap' : 'h-9 flex-nowrap'} items-center gap-1 rounded-lg border bg-white pr-1 shadow-sm focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-100 ${invalid ? 'border-red-500' : 'border-slate-300'} ${className}`}
    >
      {before}
      {shown.map(chipView)}
      {hidden > 0 && (
        <Tip text={t('moreTip', { count: hidden })}>
          <button
            type="button"
            aria-expanded={showAll}
            aria-label={t('moreTip', { count: hidden })}
            onClick={() => {
              setShowAll(!showAll);
            }}
            className="shrink-0 rounded-full border border-slate-300 bg-white px-1.5 py-0.5 text-xs font-semibold text-slate-800 hover:border-brand-400"
          >
            +{hidden}
          </button>
        </Tip>
      )}
      {showAll && hidden > 0 && (
        <div
          role="group"
          aria-label={label}
          className="absolute top-full left-0 z-30 mt-1 flex max-h-56 w-72 flex-wrap gap-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg"
        >
          {chips.map(chipView)}
        </div>
      )}
      <input
        id={id}
        type={type}
        aria-label={label}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        placeholder={chips.length && morePlaceholder ? morePlaceholder : placeholder}
        value={draft}
        onChange={(e) => {
          const text = e.target.value;
          // A comma turns what came before it into chips.
          if (text.includes(',')) commit(text);
          else update(chips, text);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && draft.trim()) {
            e.preventDefault();
            commit(draft);
          } else if (e.key === 'Backspace' && !draft && chips.length) {
            update(chips.slice(0, -1), '');
          }
        }}
        className={`min-w-24 flex-1 border-0 bg-transparent px-1 font-normal text-slate-900 focus:ring-0 focus:outline-none ${inputClassName}`}
      />
      {after}
    </div>
  );
}
