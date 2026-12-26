import type { ApplyQueueItem, QueueAction, QueueUndo } from '@jobsearch/data';
import {
  APPLY_QUEUE_URL,
  useApplyQueue,
  useApplyQueuePrompt,
  useKitRun,
  useQueueActions,
  useSaveApplyQueueReply,
  useUpdateJobStatus,
  useWriteCoverLetter,
} from '@jobsearch/data';
import {
  Check,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  LoaderCircle,
  Pencil,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { GuideTip } from '../../../components/GuideTip';
import { Icon, OpensElsewhere } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useToast } from '../../../components/Toasts';
import { useErrorText } from '../../../i18n/useErrorText';
import {
  downloadQueueZip,
  kitPdfUrls,
  saveFiles,
  useAlsoDownload,
} from '../../../lib/kit-downloads';
import { usePromptCopy } from '../../../lib/use-prompt-copy';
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
  const prompt = useApplyQueuePrompt();
  const save = useSaveApplyQueueReply();
  const [note, setNote] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [showing, setShowing] = useState(false);
  const data = prompt.data;
  const count = data?.jobIds.length ?? 0;
  const jobs = t('jobs', { count });

  const copier = usePromptCopy(data?.prompt);
  const copyAndOpen = async () => {
    if (!data) return;
    // A prompt too long for your chat comes in parts; the chat opens with part 1.
    const copied = await copier.copyNext();
    if (!copied.ok) setNote(t('copyFailed'));
    else if (copier.total > 1) setNote(t('partsHint', { total: copier.total }));
    else setNote(t('copied', { jobs }));
    if (copied.first) window.open(copier.chat.url, '_blank', 'noopener');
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
            {copier.total > 1
              ? t('copyPart', { part: copier.part, total: copier.total })
              : t('copyShort')}
            {copier.part === 1 && <OpensElsewhere />}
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

/** Ready, Writing… or Needs a reply, as a small coloured chip. */
function StatusChip({ item, writing }: { item: ApplyQueueItem; writing: boolean }) {
  const t = useTranslations('Jobs.queue');
  const [text, tone] = item.ready
    ? [t('ready'), 'bg-emerald-50 text-emerald-800']
    : writing
      ? [t('rowWriting'), 'bg-slate-100 text-slate-800']
      : [t('needsReply'), 'bg-amber-50 text-amber-900'];
  return (
    <span className={`shrink-0 rounded-full px-1.5 text-[11px] leading-4 font-semibold ${tone}`}>
      {text}
    </span>
  );
}

// Row icons stay grey until you point at the row; tick and X keep their colour.
const GREY = 'border-slate-200 text-slate-500 group-hover:text-slate-800 hover:bg-slate-50';
/** The CL half when the job has a cover letter: gold, so you see at once it is there. */
const GOLD = 'border-amber-400 text-amber-800 hover:bg-amber-50';

/**
 * One queued job on one line: number, title with company and status, then CV | CL, the job ad,
 * ✓ Applied, Hide and ✕. No move arrows: the number is simply the order you added jobs.
 */
function QueueRow({
  item,
  writing,
  loading,
  onOpenJob,
  onSave,
  onAction,
}: {
  item: ApplyQueueItem;
  writing: boolean;
  /** Which file is downloading now ("<jobId>:resume"). */
  loading: string | null;
  onOpenJob: (jobId: string) => void;
  onSave: (jobId: string, kind: 'resume' | 'cover') => void;
  onAction: (action: QueueAction, item: ApplyQueueItem) => void;
}) {
  const t = useTranslations('Jobs.queue');
  const tDownload = useTranslations('Jobs.download');
  return (
    // One line in the panel; on a phone-size screen the icons move under the title.
    <li className="group flex flex-wrap items-center gap-2 px-2.5 py-2 sm:flex-nowrap">
      <span
        aria-hidden="true"
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700 tabular-nums"
      >
        {item.number}
      </span>
      <span className="flex min-w-0 flex-1 basis-[calc(100%-2.5rem)] flex-col sm:basis-0">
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
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-slate-600">
          <span className="truncate">{item.company}</span>
          <StatusChip item={item} writing={writing} />
          {item.rewriteChanges != null && (
            <Tip text={t('changesHint')}>
              <button
                type="button"
                onClick={() => {
                  onOpenJob(item.jobId);
                }}
                className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-500 bg-brand-50 px-1.5 text-[11px] font-semibold text-slate-900 hover:bg-brand-100"
              >
                <Icon icon={Pencil} size="xs" />
                {t('changes', { count: item.rewriteChanges })}
                {item.kitScore != null && (
                  <span className="font-normal text-slate-600"> · {item.kitScore}%</span>
                )}
              </button>
            </Tip>
          )}
        </span>
      </span>
      <span className="flex w-full shrink-0 items-center justify-end gap-2 sm:w-auto">
        {/* CV and cover letter: one split button, each half downloads its own PDF. */}
        <span className="flex shrink-0">
          {(['resume', 'cover'] as const).map((kind) => {
            const busy = loading === `${item.jobId}:${kind}`;
            // Kits leave the cover letter out by default: then CL writes it when you click,
            // even before the job has a kit (your master resume is then its CV).
            const toWrite = kind === 'cover' && !item.hasCover;
            const tip =
              busy && toWrite
                ? tDownload('coverWriting')
                : toWrite
                  ? tDownload('coverWrite')
                  : item.ready
                    ? tDownload(kind)
                    : tDownload('noKit');
            return (
              <Tip key={kind} text={tip}>
                <button
                  type="button"
                  disabled={(!item.ready && !toWrite) || busy}
                  aria-busy={busy}
                  onClick={() => {
                    onSave(item.jobId, kind);
                  }}
                  className={`flex h-7 items-center gap-0.5 border bg-white px-1.5 text-xs font-semibold disabled:opacity-40 ${
                    kind === 'cover' && item.hasCover ? GOLD : GREY
                  } ${kind === 'resume' ? 'rounded-l-md' : '-ml-px rounded-r-md'}`}
                  aria-label={
                    toWrite
                      ? tDownload('coverWriteLabel', { title: item.title })
                      : tDownload(`${kind}Label`, { title: item.title })
                  }
                >
                  {kind === 'resume' && <Icon icon={Download} size="xs" />}
                  {toWrite &&
                    (busy ? (
                      <Icon icon={LoaderCircle} size="xs" className="animate-spin" />
                    ) : (
                      <Icon icon={Pencil} size="xs" />
                    ))}
                  {tDownload(`${kind}Short`)}
                </button>
              </Tip>
            );
          })}
        </span>
        {item.url && (
          <Tip text={t('postingHint')}>
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className={`${ICON} ${GREY}`}
              aria-label={t('postingLabel', { title: item.title })}
            >
              <Icon icon={ExternalLink} />
            </a>
          </Tip>
        )}
        <Tip text={t('appliedHint')}>
          <button
            type="button"
            onClick={() => {
              onAction('applied', item);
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
              onAction('hidden', item);
            }}
            className={`${ICON} ${GREY}`}
            aria-label={t('hideLabel', { title: item.title })}
          >
            <Icon icon={EyeOff} />
          </button>
        </Tip>
        <Tip text={t('removeHint')}>
          <button
            type="button"
            onClick={() => {
              onAction('removed', item);
            }}
            className={`${ICON} border-red-200 text-red-700 hover:bg-red-50`}
            aria-label={t('remove', { title: item.title })}
          >
            <Icon icon={X} />
          </button>
        </Tip>
      </span>
    </li>
  );
}

/** For five seconds after ✓, Hide or ✕: what happened, with Undo. */
function UndoBar({
  last,
  onUndo,
  onClose,
}: {
  last: QueueUndo;
  onUndo: () => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations('Jobs.queue');
  return (
    <div
      role="status"
      className="flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white"
    >
      <span className="min-w-0 flex-1 truncate">
        {t(`undo.${last.action}`, { title: last.item.title })}
      </span>
      <Tip text={t('undo.hint')}>
        <button
          type="button"
          onClick={() => {
            void onUndo();
          }}
          className="shrink-0 rounded px-1.5 font-semibold text-brand-400 hover:bg-white/10"
        >
          {t('undo.button')}
        </button>
      </Tip>
      <Tip text={t('undo.close')}>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('undo.close')}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-300 hover:bg-white/10"
        >
          <Icon icon={X} size="xs" />
        </button>
      </Tip>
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
  const actions = useQueueActions();
  const updateStatus = useUpdateJobStatus();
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
  const writeCover = useWriteCoverLetter();
  const toast = useToast();
  const saveOne = (jobId: string, kind: 'resume' | 'cover') => {
    const key = `${jobId}:${kind}`;
    setLoading(key);
    // No cover letter yet: your AI key writes it first, then it downloads like the CV.
    const needsLetter = kind === 'cover' && !items.find((item) => item.jobId === jobId)?.hasCover;
    const ready = needsLetter ? writeCover.mutateAsync(jobId) : Promise.resolve(true);
    void ready
      .then(() => saveFiles([kitPdfUrls(jobId)[kind]]))
      .catch((error: unknown) => {
        toast(tDownload('coverFailed', { error: errorText(error) }), { tone: 'error' });
      })
      .finally(() => {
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
            {items.map((item) => (
              <QueueRow
                key={item.jobId}
                item={item}
                writing={writingId === item.jobId}
                loading={loading}
                onOpenJob={onOpenJob}
                onSave={saveOne}
                onAction={actions.run}
              />
            ))}
          </ol>
        </section>
      )}

      {actions.last && (
        <UndoBar last={actions.last} onUndo={actions.undo} onClose={actions.dismiss} />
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
      {(actions.error ?? updateStatus.error) && (
        <p role="alert" className="text-red-700">
          {t('changeError', { error: errorText(actions.error ?? updateStatus.error) })}
        </p>
      )}
    </div>
  );
}
