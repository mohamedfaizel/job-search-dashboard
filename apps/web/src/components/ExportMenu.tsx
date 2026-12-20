'use client';

import type { ExportFormat, ExportKind, JobFilterInput, JobSortInput } from '@jobsearch/data';
import { base64Text, useExportJobs } from '@jobsearch/data';
import type { LucideIcon } from 'lucide-react';
import { ClipboardCopy, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { Tip } from '@/components/Tip';
import { useErrorText } from '@/i18n/useErrorText';
import { Icon } from './Icon';

interface Props {
  /** My Jobs, or the Tracker (only the jobs with a status). */
  kind?: ExportKind;
  filter?: JobFilterInput | undefined;
  sort?: JobSortInput | undefined;
  /** The columns you see, by their table id. */
  columns: string[];
}

/** Hands the browser a base64 file to save under `name`. */
export function saveBase64(base64: string, name: string, type: string): void {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

const CHOICES: { format: ExportFormat; icon: LucideIcon; key: 'xlsx' | 'csv' | 'copy' }[] = [
  { format: 'XLSX', icon: FileSpreadsheet, key: 'xlsx' },
  { format: 'CSV', icon: FileText, key: 'csv' },
  { format: 'TSV', icon: ClipboardCopy, key: 'copy' },
];

/**
 * The ⤓ button on My Jobs and the Tracker: the jobs you see, with the columns you see, as an
 * Excel file, a CSV file, or a table on the clipboard to paste into mail, Word or Sheets.
 */
export function ExportMenu({ kind = 'MY_JOBS', filter, sort, columns }: Props) {
  const t = useTranslations('Common.export');
  const errorText = useErrorText();
  const locale = useLocale();
  const exportJobs = useExportJobs();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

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

  const run = async (format: ExportFormat) => {
    setNote(null);
    try {
      const file = await exportJobs.mutateAsync({
        ...(filter ? { filter } : {}),
        ...(sort ? { sort } : {}),
        columns,
        format,
        kind,
        language: locale === 'de' ? 'de' : 'en',
      });
      if (format === 'TSV') {
        await navigator.clipboard.writeText(base64Text(file.base64));
        setNote(t('copied', { count: file.rows }));
      } else {
        saveBase64(file.base64, file.fileName, file.mimeType);
        setNote(t('saved', { count: file.rows }));
      }
      if (file.capped) setNote((now) => `${now ?? ''} ${t('capped')}`.trim());
    } catch (error) {
      setNote(errorText(error));
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <Tip text={t('menu')}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={t('menu')}
          onClick={() => {
            setOpen((o) => !o);
          }}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <Icon icon={Download} />
        </button>
      </Tip>
      <div
        id={panelId}
        hidden={!open}
        className="absolute right-0 z-30 mt-1 w-60 rounded-lg border border-slate-200 bg-white p-1.5 text-sm shadow-lg"
      >
        <ul className="space-y-0.5">
          {CHOICES.map(({ format, icon, key }) => (
            <li key={format}>
              <Tip text={t(`${key}Tip`)}>
                <button
                  type="button"
                  disabled={exportJobs.isPending}
                  onClick={() => {
                    void run(format);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Icon icon={icon} className="text-slate-600" />
                  {t(key)}
                </button>
              </Tip>
            </li>
          ))}
        </ul>
        {exportJobs.isPending && <p className="px-2 pt-1 text-xs text-slate-500">{t('making')}</p>}
        {note && (
          <p role="status" className="px-2 pt-1 text-xs text-slate-600">
            {note}
          </p>
        )}
      </div>
    </div>
  );
}
