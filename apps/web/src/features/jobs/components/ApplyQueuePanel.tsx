import type { ApplyQueueItem } from '@jobsearch/data';
import {
  APPLY_QUEUE_URL,
  useApplyQueue,
  useApplyQueuePrompt,
  useKitRun,
  useChangeApplyQueue,
  useMoveInApplyQueue,
  useSaveApplyQueueReply,
  useSetJobHidden,
  useUpdateJobStatus,
} from '@jobsearch/data';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Copy,
  Download,
  Eye,
  EyeOff,
  Pencil,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { GuideTip } from '../../../components/GuideTip';
import { Icon, OpensElsewhere } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { useAiChat } from '../../../lib/ai-chat';
import {
  downloadQueueZip,
  kitPdfUrls,
  saveFiles,
  useAlsoDownload,
} from '../../../lib/kit-downloads';
import { AlsoDownload } from './AlsoDownload';
import { CopyText } from './CopyText';
import { GoneMark } from './StillOpen';
import { WriteWithKey } from './WriteWithKey';

/**
 * The one prompt for Claude in Chrome that works through the whole queue, never submitting. It
 * stays in English whatever your language: it is for Claude, not for you.
 */
function queuePrompt(count: number): string {
  const jobs = count === 1 ? 'one job' : `${String(count)} jobs`;
  return `Please help me apply for ${jobs} in my Apply queue. First open ${APPLY_QUEUE_URL} and read all of it. Then take the jobs one at a time, each in a new tab: open its Apply kit link, then its posting, and fill in the application form following the kit's instructions. Leave the resume and cover letter upload boxes for me: I attach the PDFs myself. Never click Submit: leave each form filled in on its own tab. At the end, tell me for each job what you filled in and what is left for me.`;
}

const LINK = 'text-brand-700 hover:underline';
const PRIMARY =
  'rounded-md bg-brand-600 px-3 py-1.5 font-medium text-white hover:bg-brand-700 disabled:opacity-50';
const CHAT =
  'flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const ICON =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-md border bg-white text-sm disabled:opacity-50';

function CopyIcon() {
  return <Icon icon={Copy} size="xs" />;
}

function PasteIcon() {
  return <Icon icon={ClipboardList} size="xs" />;
}

function EyeIcon() {
  return <Icon icon={Eye} size="xs" />;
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
        <Tip text={t('copyHint')}>
          <button
            type="button"
            aria-label={copyLabel}
            className={CHAT}
            disabled={!data?.prompt}
            onClick={() => {
              void copyAndOpen();
            }}
          >
            <CopyIcon />
            {t('copyShort')}
            <OpensElsewhere />
          </button>
        </Tip>
        <Tip text={t('pasteHint')}>
          <button
            type="button"
            aria-label={save.isPending ? t('saving') : t('pasteButton')}
            className={CHAT}
            disabled={save.isPending || !data?.prompt}
            onClick={() => {
              void pasteFromClipboard();
            }}
          >
            <PasteIcon />
            {t('pasteShort')}
          </button>
        </Tip>
        <Tip text={t('pasteYourself')}>
          <button
            type="button"
            aria-label={t('pasteYourself')}
            className={`${ICON} border-slate-300 text-slate-700 hover:bg-slate-50`}
            aria-expanded={pasting}
            onClick={() => {
              setPasting((open) => !open);
            }}
          >
            <Icon icon={Pencil} />
          </button>
        </Tip>
        {data?.prompt && (
          <Tip text={t('showPrompt')}>
            <button
              type="button"
              aria-label={t('showPrompt')}
              className={`${ICON} border-slate-300 text-slate-700 hover:bg-slate-50`}
              aria-expanded={showing}
              onClick={() => {
                setShowing((open) => !open);
              }}
            >
              <EyeIcon />
            </button>
          </Tip>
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
  const setHidden = useSetJobHidden();
  const kitRun = useKitRun();
  const writingId = kitRun.data?.running ? kitRun.data.jobId : null;
  const [savedNote, setSavedNote] = useState<string | null>(null);
  // Set once you click "Write with my key", so its result stays after every job is ready.
  const [keyStarted, setKeyStarted] = useState(false);
  const items = queue.data ?? [];
  const [alsoDownload, setAlsoDownload] = useAlsoDownload();
  const [downloadNote, setDownloadNote] = useState<string | null>(null);
  const tDownload = useTranslations('Jobs.download');

  // Which file is loading now ("<jobId>:resume"), so its button shows it is busy.
  const [loading, setLoading] = useState<string | null>(null);
  const saveOne = (jobId: string, kind: 'resume' | 'cover') => {
    const key = `${jobId}:${kind}`;
    setLoading(key);
    void saveFiles([kitPdfUrls(jobId)[kind]]).finally(() => {
      setLoading((now) => (now === key ? null : now));
    });
  };

  // With the box ticked, Copy prompt also downloads one ZIP with the PDFs of every job with a kit.
  const downloadForPrompt = () => {
    if (!alsoDownload) {
      setDownloadNote(null);
      return;
    }
    const ready = items.filter((item) => item.ready).length;
    const skipped = items.length - ready;
    if (ready === 0) {
      setDownloadNote(tDownload('queueNote', { count: 0, skipped }));
      return;
    }
    setDownloadNote(tDownload('zipMaking', { count: ready }));
    void downloadQueueZip().then((ok) => {
      setDownloadNote(
        ok ? tDownload('queueNote', { count: ready, skipped }) : tDownload('zipFailed'),
      );
    });
  };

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
      {n === 1 && <GuideTip id="applyQueue" />}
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
          <OpensElsewhere />
        </a>
        {items.length > 0 && (
          <Tip text={t('markAllHint')}>
            <button
              type="button"
              onClick={() => {
                markApplied(items);
              }}
              className="ml-auto rounded-md border border-emerald-600 bg-white px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
            >
              <Icon icon={Check} size="xs" inline />
              {t('markAll')}
            </button>
          </Tip>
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
          <Icon icon={Check} size="xs" inline />
          {savedNote}
        </p>
      )}

      {items.length > 0 && (
        <section className="space-y-2">
          {step(2, t('stepApply'), notReady > 0)}
          <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {items.map((item, index) => (
              // On a phone the buttons move under the title instead of squeezing it.
              <li key={item.jobId} className="flex flex-wrap items-center gap-2 px-2.5 py-2">
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700 tabular-nums"
                >
                  {item.number}
                </span>
                <span className="flex flex-col">
                  <Tip text={t('moveUpHint')}>
                    <button
                      type="button"
                      disabled={index === 0 || move.isPending}
                      onClick={() => {
                        move.mutate({ jobId: item.jobId, direction: 'UP' });
                      }}
                      aria-label={t('moveUp', { title: item.title })}
                      className="h-3.5 px-1 text-[10px] leading-none text-slate-600 hover:text-slate-900 disabled:opacity-25"
                    >
                      <Icon icon={ChevronUp} />
                    </button>
                  </Tip>
                  <Tip text={t('moveDownHint')}>
                    <button
                      type="button"
                      disabled={index === items.length - 1 || move.isPending}
                      onClick={() => {
                        move.mutate({ jobId: item.jobId, direction: 'DOWN' });
                      }}
                      aria-label={t('moveDown', { title: item.title })}
                      className="h-3.5 px-1 text-[10px] leading-none text-slate-600 hover:text-slate-900 disabled:opacity-25"
                    >
                      <Icon icon={ChevronDown} />
                    </button>
                  </Tip>
                </span>
                <span className="min-w-40 flex-1">
                  <span className="flex min-w-0 items-center">
                    <Tip text={t('openJob')}>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenJob(item.jobId);
                        }}
                        className="block max-w-full min-w-0 truncate text-left font-medium text-slate-900 hover:text-brand-700 hover:underline"
                      >
                        {item.title}
                      </button>
                    </Tip>
                    <GoneMark job={item} />
                  </span>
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
                {(['resume', 'cover'] as const).map((kind) => (
                  <Tip key={kind} text={item.ready ? tDownload(kind) : tDownload('noKit')}>
                    <button
                      type="button"
                      disabled={!item.ready || loading === `${item.jobId}:${kind}`}
                      onClick={() => {
                        saveOne(item.jobId, kind);
                      }}
                      className={`${ICON} w-auto gap-0.5 border-slate-300 px-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40`}
                      aria-label={tDownload(`${kind}Label`, { title: item.title })}
                    >
                      {tDownload(`${kind}Short`)}
                      <Icon icon={Download} size="xs" />
                    </button>
                  </Tip>
                ))}
                {item.url && (
                  <Tip text={t('postingHint')}>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-800 hover:bg-slate-50"
                      aria-label={t('postingLabel', { title: item.title })}
                    >
                      {t('posting')}
                      <OpensElsewhere />
                    </a>
                  </Tip>
                )}
                <Tip text={t('appliedHint')}>
                  <button
                    type="button"
                    onClick={() => {
                      markApplied([item]);
                    }}
                    className={`${ICON} border-emerald-300 text-emerald-700 hover:bg-emerald-50`}
                    aria-label={t('appliedLabel', { title: item.title })}
                  >
                    <Icon icon={Check} />
                  </button>
                </Tip>
                <Tip text={t('hideHint')}>
                  <button
                    type="button"
                    onClick={() => {
                      // Some posting pages do not open: hide the job, it also leaves every list.
                      setHidden.mutate({ id: item.jobId, hidden: true });
                    }}
                    className={`${ICON} border-slate-300 text-slate-700 hover:bg-slate-50`}
                    aria-label={t('hideLabel', { title: item.title })}
                  >
                    <Icon icon={EyeOff} />
                  </button>
                </Tip>
                <Tip text={t('removeHint')}>
                  <button
                    type="button"
                    onClick={() => {
                      change.mutate({ jobIds: [item.jobId], remove: true });
                    }}
                    className={`${ICON} border-red-200 text-red-700 hover:bg-red-50`}
                    aria-label={t('remove', { title: item.title })}
                  >
                    <Icon icon={X} />
                  </button>
                </Tip>
              </li>
            ))}
          </ol>
        </section>
      )}

      {items.length > 0 && (
        <section className="space-y-2">
          {step(3, t('stepChrome'), true)}
          <AlsoDownload
            on={alsoDownload}
            onChange={setAlsoDownload}
            hint={tDownload('alsoQueueHint')}
            label={tDownload('alsoQueue')}
          />
          <CopyText
            onCopy={downloadForPrompt}
            primary
            label={t('copyPrompt')}
            text={queuePrompt(items.length)}
            copiedHint={t('copiedHint')}
            boxLabel={t('promptBox')}
          />
          {downloadNote && (
            <p role="status" className="text-xs text-slate-600">
              {downloadNote}
            </p>
          )}
        </section>
      )}
      {(change.isError || move.isError || updateStatus.isError || setHidden.isError) && (
        <p role="alert" className="text-red-700">
          {t('changeError', {
            error: errorText(change.error ?? move.error ?? updateStatus.error ?? setHidden.error),
          })}
        </p>
      )}
    </div>
  );
}
