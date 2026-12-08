import type { ApplyQueueItem } from '@jobsearch/data';
import {
  APPLY_QUEUE_URL,
  applyKitUrl,
  useApplyQueue,
  useApplyQueuePrompt,
  useKitRun,
  useChangeApplyQueue,
  useMoveInApplyQueue,
  useSaveApplyQueueReply,
  useUpdateJobStatus,
} from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useErrorText } from '../../../i18n/useErrorText';
import { useAiChat } from '../../../lib/ai-chat';
import { CopyText } from './CopyText';
import { WriteWithKey } from './WriteWithKey';

/**
 * The one prompt for Claude in Chrome that works through the whole queue, never submitting. It
 * stays in English whatever your language: it is for Claude, not for you.
 */
function queuePrompt(count: number): string {
  const jobs = count === 1 ? 'one job' : `${String(count)} jobs`;
  return `Please help me apply for ${jobs} in my Apply queue. First open ${APPLY_QUEUE_URL} and read all of it. Then take the jobs one at a time, each in a new tab: open its Apply kit link, then its posting, and fill in the application form following the kit's instructions. Never click Submit: leave each form filled in on its own tab. At the end, tell me for each job what you filled in and what is left for me.`;
}

const LINK = 'text-brand-700 hover:underline';
const PRIMARY =
  'rounded-md bg-brand-600 px-3 py-1.5 font-medium text-white hover:bg-brand-700 disabled:opacity-50';
const CHAT =
  'flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const ICON =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-md border bg-white text-sm disabled:opacity-50';

const SVG = {
  viewBox: '0 0 24 24',
  className: 'h-3.5 w-3.5',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

function CopyIcon() {
  return (
    <svg {...SVG}>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h10" />
    </svg>
  );
}

function PasteIcon() {
  return (
    <svg {...SVG}>
      <rect x="6" y="4" width="12" height="17" rx="2" />
      <path d="M9 4V3h6v1M9 11h6M9 15h4" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg {...SVG}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/**
 * Writes the replies for the jobs that have none, with one Claude chat: copy one prompt for up
 * to 5 jobs, then paste Claude's whole reply back and each job gets its own part.
 */
function WriteAll({ waiting, onSaved }: { waiting: number; onSaved: (note: string) => void }) {
  const errorText = useErrorText();
  const t = useTranslations('Jobs.queue');
  const chat = useAiChat();
  const prompt = useApplyQueuePrompt();
  const save = useSaveApplyQueueReply();
  const [note, setNote] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [showing, setShowing] = useState(false);
  const data = prompt.data;
  const count = data?.jobIds.length ?? 0;
  const jobs = t('jobs', { count });

  const copyAndOpen = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.prompt);
      setNote(t('copied', { jobs }));
    } catch {
      setNote(t('copyFailed'));
    }
    window.open(chat.url, '_blank', 'noopener');
  };
  const saveReply = (reply: string) => {
    const before = waiting;
    save.mutate(reply, {
      onSuccess: (queue) => {
        const left = queue.filter((item) => !item.ready).length;
        setNote(null);
        // Said by the panel: this card goes away once every job is ready.
        onSaved(t('savedReplies', { done: before - left, total: before }));
        setText('');
        setPasting(false);
      },
    });
  };
  const pasteFromClipboard = async () => {
    try {
      const reply = await navigator.clipboard.readText();
      if (reply.trim()) {
        saveReply(reply);
        return;
      }
    } catch {
      // Blocked: the box below takes it instead.
    }
    setPasting(true);
  };

  const copyLabel = count > 0 ? t('copyButton', { jobs }) : t('copyButtonAll');
  return (
    <div className="space-y-2">
      {/* One compact row: the free chat's copy and paste, as small icon buttons with tips. */}
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate text-xs text-slate-600">
          {waiting > count && count > 0 ? t('noKeyMore', { now: count }) : t('noKey')}
        </span>
        <button
          type="button"
          aria-label={copyLabel}
          title={t('copyHint')}
          className={CHAT}
          disabled={!data?.prompt}
          onClick={() => {
            void copyAndOpen();
          }}
        >
          <CopyIcon />
          {t('copyShort')}
        </button>
        <button
          type="button"
          aria-label={save.isPending ? t('saving') : t('pasteButton')}
          title={t('pasteHint')}
          className={CHAT}
          disabled={save.isPending || !data?.prompt}
          onClick={() => {
            void pasteFromClipboard();
          }}
        >
          <PasteIcon />
          {t('pasteShort')}
        </button>
        <button
          type="button"
          aria-label={t('pasteYourself')}
          title={t('pasteYourself')}
          className={`${ICON} border-slate-300 text-slate-700 hover:bg-slate-50`}
          aria-expanded={pasting}
          onClick={() => {
            setPasting((open) => !open);
          }}
        >
          ✎
        </button>
        {data?.prompt && (
          <button
            type="button"
            aria-label={t('showPrompt')}
            title={t('showPrompt')}
            className={`${ICON} border-slate-300 text-slate-700 hover:bg-slate-50`}
            aria-expanded={showing}
            onClick={() => {
              setShowing((open) => !open);
            }}
          >
            <EyeIcon />
          </button>
        )}
      </div>
      {note && (
        <p role="status" className="text-xs text-slate-700">
          {note}
        </p>
      )}
      {pasting && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            saveReply(text);
          }}
        >
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
            }}
            aria-label={t('replyBox')}
            placeholder={t('replyPlaceholder')}
            rows={6}
            className="w-full rounded-md border border-slate-300 bg-white p-2 text-slate-900"
          />
          <button type="submit" className={PRIMARY} disabled={save.isPending || !text.trim()}>
            {t('saveReplies')}
          </button>
        </form>
      )}
      {showing && data?.prompt && (
        <textarea
          readOnly
          value={data.prompt}
          aria-label={t('promptForJobs')}
          rows={8}
          className="w-full rounded-md border border-slate-200 bg-white p-2 font-mono text-xs text-slate-700"
        />
      )}
      {(prompt.isError || save.isError) && (
        <p role="alert" className="text-red-700">
          {save.isError
            ? t('saveError', { error: errorText(save.error) })
            : t('promptError', { error: errorText(prompt.error) })}
        </p>
      )}
    </div>
  );
}

/**
 * The jobs you lined up to apply for, as a tab of the Quick panel. Three steps: (1) the AI
 * writes each cover letter and the form answers (your key, or the free copy-and-paste chat),
 * (2) you apply one by one, or (3) Claude in Chrome fills every form (it stops before Submit).
 */
export function ApplyQueuePanel({
  onOpenJob,
  queueOnly = false,
  onToggleQueueOnly,
}: {
  onOpenJob: (jobId: string) => void;
  /** True while the table shows only the queued jobs. */
  queueOnly?: boolean;
  onToggleQueueOnly?: (() => void) | undefined;
}) {
  const errorText = useErrorText();
  const t = useTranslations('Jobs.queue');
  const queue = useApplyQueue();
  const change = useChangeApplyQueue();
  const move = useMoveInApplyQueue();
  const updateStatus = useUpdateJobStatus();
  const kitRun = useKitRun();
  const writingId = kitRun.data?.running ? kitRun.data.jobId : null;
  const [savedNote, setSavedNote] = useState<string | null>(null);
  // Set once you click "Write with my key", so its result stays after every job is ready.
  const [keyStarted, setKeyStarted] = useState(false);
  const items = queue.data ?? [];

  const notReady = items.filter((item) => !item.ready).length;
  // Marking a job Applied takes it out of the queue on the server; the status change refreshes it.
  const markApplied = (list: ApplyQueueItem[]) => {
    for (const item of list) updateStatus.mutate({ id: item.jobId, status: 'APPLIED' });
  };
  const step = (n: number, title: string, done = false) => (
    <h3 className="flex items-center gap-2 font-semibold text-slate-900">
      <span
        aria-hidden="true"
        className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
          done ? 'bg-slate-200 text-slate-700' : 'bg-slate-900 text-brand-400'
        }`}
      >
        {n}
      </span>
      {title}
    </h3>
  );

  return (
    <div className="space-y-4 text-sm">
      {items.length === 0 && <p className="text-slate-600">{t('empty')}</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {onToggleQueueOnly && (
          <label className="flex items-center gap-1.5 text-slate-700">
            <input type="checkbox" checked={queueOnly} onChange={onToggleQueueOnly} />
            {t('showInTable')}
          </label>
        )}
        <a href={APPLY_QUEUE_URL} target="_blank" rel="noreferrer" className={LINK}>
          {t('openPage')}
        </a>
        {items.length > 0 && (
          <button
            type="button"
            title={t('markAllHint')}
            onClick={() => {
              markApplied(items);
            }}
            className="ml-auto rounded-md border border-emerald-600 bg-white px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
          >
            ✓ {t('markAll')}
          </button>
        )}
      </div>

      {(notReady > 0 || keyStarted) && (
        <section className="overflow-hidden rounded-lg border border-brand-400">
          <div className="flex items-center gap-2 bg-brand-50 px-3 py-2">
            {step(1, t('stepWrite'))}
            {notReady > 0 && (
              <span className="ml-auto text-xs font-semibold text-amber-800">
                {t('missing', { count: notReady, total: items.length })}
              </span>
            )}
          </div>
          <div className="space-y-3 px-3 py-3">
            <WriteWithKey
              waiting={notReady}
              started={keyStarted}
              onStart={() => {
                setKeyStarted(true);
              }}
            />
            {notReady > 0 && <WriteAll waiting={notReady} onSaved={setSavedNote} />}
          </div>
        </section>
      )}
      {savedNote && (
        <p role="status" className="text-emerald-700">
          ✓ {savedNote}
        </p>
      )}

      {items.length > 0 && (
        <section className="space-y-2">
          {step(2, t('stepApply'), notReady > 0)}
          <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {items.map((item, index) => (
              <li key={item.jobId} className="flex items-center gap-2 px-2.5 py-2">
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700 tabular-nums"
                >
                  {item.number}
                </span>
                <span className="flex flex-col">
                  <button
                    type="button"
                    disabled={index === 0 || move.isPending}
                    onClick={() => {
                      move.mutate({ jobId: item.jobId, direction: 'UP' });
                    }}
                    aria-label={t('moveUp', { title: item.title })}
                    title={t('moveUpHint')}
                    className="h-3.5 px-1 text-[10px] leading-none text-slate-600 hover:text-slate-900 disabled:opacity-25"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    disabled={index === items.length - 1 || move.isPending}
                    onClick={() => {
                      move.mutate({ jobId: item.jobId, direction: 'DOWN' });
                    }}
                    aria-label={t('moveDown', { title: item.title })}
                    title={t('moveDownHint')}
                    className="h-3.5 px-1 text-[10px] leading-none text-slate-600 hover:text-slate-900 disabled:opacity-25"
                  >
                    ▼
                  </button>
                </span>
                <span className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenJob(item.jobId);
                    }}
                    title={t('openJob')}
                    className="block max-w-full truncate text-left font-medium text-slate-900 hover:text-brand-700 hover:underline"
                  >
                    {item.title}
                  </button>
                  <span className="text-xs text-slate-600">{item.company} · </span>
                  <span
                    className={`text-xs ${
                      item.ready
                        ? 'text-emerald-700'
                        : writingId === item.jobId
                          ? 'font-semibold text-slate-900'
                          : 'text-amber-800'
                    }`}
                  >
                    {item.ready
                      ? t('ready')
                      : writingId === item.jobId
                        ? t('rowWriting')
                        : t('needsReply')}
                  </span>
                </span>
                <a
                  href={applyKitUrl(item.jobId)}
                  target="_blank"
                  rel="noreferrer"
                  title={t('kitHint')}
                  className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-800 hover:bg-slate-50"
                  aria-label={t('kitLabel', { title: item.title })}
                >
                  {t('kit')}
                </a>
                {item.url && (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    title={t('postingHint')}
                    className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-800 hover:bg-slate-50"
                    aria-label={t('postingLabel', { title: item.title })}
                  >
                    {t('posting')}
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    markApplied([item]);
                  }}
                  title={t('appliedHint')}
                  className={`${ICON} border-emerald-300 text-emerald-700 hover:bg-emerald-50`}
                  aria-label={t('appliedLabel', { title: item.title })}
                >
                  ✓
                </button>
                <button
                  type="button"
                  onClick={() => {
                    change.mutate({ jobIds: [item.jobId], remove: true });
                  }}
                  title={t('removeHint')}
                  className={`${ICON} border-red-200 text-red-700 hover:bg-red-50`}
                  aria-label={t('remove', { title: item.title })}
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      {items.length > 0 && (
        <section className="space-y-2">
          {step(3, t('stepChrome'), true)}
          <CopyText
            primary
            label={t('copyPrompt')}
            text={queuePrompt(items.length)}
            copiedHint={t('copiedHint')}
            boxLabel={t('promptBox')}
          />
        </section>
      )}
      {(change.isError || move.isError || updateStatus.isError) && (
        <p role="alert" className="text-red-700">
          {t('changeError', {
            error: errorText(change.error ?? move.error ?? updateStatus.error),
          })}
        </p>
      )}
    </div>
  );
}
