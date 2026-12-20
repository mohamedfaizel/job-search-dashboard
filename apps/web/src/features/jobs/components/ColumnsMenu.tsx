import { Columns3 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';

export interface ColumnChoice {
  id: string;
  label: string;
  /** False for columns that must always show, like the job title. */
  canHide: boolean;
}

interface Props {
  columns: ColumnChoice[];
  /** { columnId: false } for each hidden column. */
  visibility: Record<string, boolean>;
  onToggle: (id: string) => void;
  onShowAll: () => void;
}

/** A small ▥ button (its name and tooltip say "Columns") with a checklist to show or hide each table column. */
export function ColumnsMenu({ columns, visibility, onToggle, onShowAll }: Props) {
  const t = useTranslations('Jobs.columns');
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const hiddenCount = columns.filter((c) => visibility[c.id] === false).length;

  // Close when clicking outside or pressing Escape.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <Tip
        text={
          hiddenCount > 0 ? `${t('menu')} (${t('hiddenCount', { count: hiddenCount })})` : t('menu')
        }
      >
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            setOpen((o) => !o);
          }}
          className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <Icon icon={Columns3} className="text-slate-600" />
          {/* Named by its own words (no aria-label), so the "6" you see is part of the name. */}
          <span className="sr-only">{t('menu')} </span>
          {hiddenCount > 0 && (
            <span className="rounded-full bg-brand-100 px-1.5 text-xs text-brand-700">
              {hiddenCount}
              <span className="sr-only"> {t('hiddenWord')}</span>
            </span>
          )}
        </button>
      </Tip>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={t('menuLabel')}
          className="absolute top-full right-0 z-30 mt-1 w-56 rounded-lg border border-slate-200 bg-white p-2 shadow-lg"
        >
          <ul className="max-h-80 overflow-y-auto">
            {columns.map((column) => (
              <li key={column.id}>
                <label
                  className={`flex items-center gap-2 rounded px-2 py-1 text-sm ${
                    column.canHide
                      ? 'cursor-pointer text-slate-700 hover:bg-slate-50'
                      : 'text-slate-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={visibility[column.id] !== false}
                    disabled={!column.canHide}
                    onChange={() => {
                      onToggle(column.id);
                    }}
                  />
                  {column.label}
                  {!column.canHide && <span className="text-xs">{t('alwaysShown')}</span>}
                </label>
              </li>
            ))}
          </ul>
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={onShowAll}
              className="mt-2 w-full rounded px-2 py-1 text-xs text-brand-700 hover:bg-brand-50"
            >
              {t('showAll')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
