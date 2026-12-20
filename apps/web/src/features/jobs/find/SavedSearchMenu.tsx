import type { SavedSearch } from '@jobsearch/data';
import { Bookmark, ChevronDown, Settings } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useId, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { openQuickPanel } from '../../../components/quickPanelEvents';
import { Tip } from '../../../components/Tip';
import { useDismiss } from '../../../lib/use-dismiss';

/**
 * "🔖 2 ▾" next to Advanced: your saved searches. Pick one to put it into the search line;
 * "Manage" opens them in the Quick panel. A real button, so it is clear it can be clicked, and it
 * takes no line of its own.
 */
export function SavedSearchMenu({
  searches,
  loadedId,
  onLoad,
}: {
  searches: readonly SavedSearch[];
  loadedId: number | null;
  onLoad: (search: SavedSearch) => void;
}) {
  const t = useTranslations('Jobs.find');
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(open, box, close);
  if (searches.length === 0) return null;

  return (
    <div ref={box} className="relative">
      <Tip text={t('savedTip')}>
        <button
          type="button"
          aria-label={t('savedLabel', { count: searches.length })}
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => {
            setOpen(!open);
          }}
          className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-medium text-slate-800 hover:border-brand-400"
        >
          <Icon icon={Bookmark} />
          {searches.length}
          <Icon
            icon={ChevronDown}
            size="xs"
            className={`transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </Tip>
      {open && (
        <div
          id={listId}
          role="group"
          aria-label={t('mySearches')}
          className="absolute top-full right-0 z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-lg"
        >
          <p className="px-1.5 pb-1 text-[11px] font-semibold text-slate-500">{t('savedPick')}</p>
          <ul className="max-h-60 overflow-y-auto">
            {searches.map((search) => (
              <li key={search.id}>
                <button
                  type="button"
                  aria-pressed={loadedId === search.id}
                  onClick={() => {
                    onLoad(search);
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded px-1.5 py-1.5 text-left text-sm text-slate-800 hover:bg-slate-50 aria-pressed:bg-brand-50 aria-pressed:font-semibold"
                >
                  <Icon icon={Bookmark} size="xs" />
                  <span className="truncate">{search.name}</span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              openQuickPanel('saved');
            }}
            className="mt-1 flex w-full items-center gap-2 border-t border-slate-100 px-1.5 pt-2 text-left text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <Icon icon={Settings} size="xs" />
            {t('savedManage')}
          </button>
        </div>
      )}
    </div>
  );
}
