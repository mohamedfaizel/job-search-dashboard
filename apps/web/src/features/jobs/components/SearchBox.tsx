import { chipsOf, similarTitles } from '@jobsearch/data';
import { Search, Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ChipField } from '../../../components/ChipField';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';

interface Props {
  search: string;
  onSearch: (value: string) => void;
  /** Classes for the box around the input (its width). */
  className?: string;
  /** Classes for the input itself (height, text size). */
  inputClassName?: string;
}

/** Similar titles added by one click: a few, so the list stays readable. */
const SIMILAR_MAX = 4;

/**
 * The "Job title or company" search. Each word you confirm becomes a chip, and the list shows
 * jobs that match any chip (the API splits the search at commas). It waits 300 ms after you
 * stop typing, so we don't query on every key. It sits in the Job column's header (desktop) or
 * above the cards.
 */
export function SearchBox({
  search,
  onSearch,
  className = '',
  inputClassName = 'py-1.5 text-sm',
}: Props) {
  const t = useTranslations('Jobs.toolbar');
  const [value, setValue] = useState(search);

  // Keep the box in sync when the search is cleared from elsewhere (e.g. "Clear all").
  // Adjusting state while rendering is React's recommended alternative to an effect here.
  const [lastSearch, setLastSearch] = useState(search);
  if (search !== lastSearch) {
    setLastSearch(search);
    setValue(search);
  }

  useEffect(() => {
    if (value === search) return;
    const timer = setTimeout(() => {
      onSearch(value);
    }, 300);
    return () => {
      clearTimeout(timer);
    };
  }, [value, search, onSearch]);

  const chips = chipsOf(value);
  const ideas = chips.length ? similarTitles(chips).slice(0, SIMILAR_MAX) : [];

  return (
    <ChipField
      value={value}
      onChange={setValue}
      type="search"
      label={t('search')}
      placeholder={t('placeholder')}
      morePlaceholder={t('addTitle')}
      className={`pl-8 ${className}`}
      inputClassName={inputClassName}
      before={
        <Icon
          icon={Search}
          className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
        />
      }
      after={
        ideas.length > 0 && (
          <Tip text={t('addSimilarTip', { titles: ideas.join(', ') })}>
            <button
              type="button"
              aria-label={t('addSimilar')}
              onClick={() => {
                setValue([...chips, ...ideas].join(', '));
              }}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-amber-600 hover:bg-amber-50"
            >
              <Icon icon={Sparkles} size="xs" />
            </button>
          </Tip>
        )
      }
    />
  );
}
