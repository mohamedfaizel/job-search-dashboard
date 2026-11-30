import { useChromeJobs, usePasteChromeReply } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { InfoTip } from '../../../components/InfoTip';
import { useErrorText } from '../../../i18n/useErrorText';
import { chromePrompt } from '../chromePrompt';

const PER_PROMPT = 10;

/**
 * Job posts: alert jobs no free source had. Two buttons: "Copy prompt 1 of 3" (for the Claude
 * in Chrome extension) and "Paste reply" (reads its reply from the clipboard). The prompt and a
 * paste box stay hidden: "Edit prompt" opens the prompt, a blocked clipboard opens the box.
 * The app never opens the job pages itself; your Claude in Chrome does, when you start it.
 */
export function ChromePanel() {
  const t = useTranslations('Jobs.chrome');
  const errorText = useErrorText();
  const jobs = useChromeJobs();
  const paste = usePasteChromeReply();
  // Prompts pasted back in this visit, so the button counts "2 of 3" after the first.
  const [done, setDone] = useState(0);
  const [copied, setCopied] = useState<'ok' | 'blocked' | null>(null);
  const [editing, setEditing] = useState(false);
  const [edited, setEdited] = useState<string | null>(null);
  const [boxOpen, setBoxOpen] = useState(false);
  const [reply, setReply] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (boxOpen) box.current?.focus();
  }, [boxOpen]);

  const total = jobs.data?.total ?? 0;
  if (total === 0 && !paste.data) return null;
  const batch = jobs.data?.batch ?? [];
  const prompt = edited ?? chromePrompt(batch);
  const prompts = Math.ceil(total / PER_PROMPT);
  const error = paste.error ?? jobs.error;

  const send = (text: string) => {
    paste.mutate(text, {
      onSuccess: () => {
        setDone((n) => n + 1);
        setEdited(null);
        setReply('');
        setBoxOpen(false);
        setCopied(null);
      },
    });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied('ok');
    } catch {
      setCopied('blocked');
      setEditing(true);
    }
  };
  // Reading the clipboard asks for permission once. When it is blocked, paste in the box.
  const pasteFromClipboard = async () => {
    try {
      const value = await navigator.clipboard.readText();
      if (value.trim()) {
        send(value);
        return;
      }
    } catch {
      // Blocked: the box below takes the reply instead.
    }
    setBoxOpen(true);
  };

  return (
    <section
      aria-label={t('title')}
      className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-sm"
    >
      {total > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
            {t('badge', { count: total })}
          </span>
          <InfoTip label={t('title')} text={t('hint')} />
          <button
            type="button"
            onClick={() => {
              void copy();
            }}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-slate-800 hover:bg-slate-50"
          >
            {t('copy', { n: done + 1, of: done + prompts, count: batch.length })}
          </button>
          <button
            type="button"
            disabled={paste.isPending}
            onClick={() => {
              void pasteFromClipboard();
            }}
            className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {paste.isPending ? t('reading') : t('paste')}
          </button>
          <button
            type="button"
            aria-expanded={editing}
            onClick={() => {
              setEditing((open) => !open);
            }}
            className="text-xs text-slate-600 underline hover:text-slate-900"
          >
            {t('edit')}
          </button>
        </div>
      )}
      {copied === 'ok' && (
        <p role="status" className="text-xs text-emerald-700">
          {t('copied')}
        </p>
      )}
      {copied === 'blocked' && (
        <p role="alert" className="text-xs text-amber-800">
          {t('copyBlocked')}
        </p>
      )}
      {editing && total > 0 && (
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-700">{t('promptLabel')}</span>
          <textarea
            value={prompt}
            onChange={(event) => {
              setEdited(event.target.value);
            }}
            rows={10}
            className="w-full rounded-md border border-slate-300 p-2 font-mono text-xs"
          />
        </label>
      )}
      {boxOpen && (
        <div className="space-y-1">
          <label className="block space-y-1">
            <span className="text-xs text-slate-700">{t('boxLabel')}</span>
            <textarea
              ref={box}
              value={reply}
              onChange={(event) => {
                setReply(event.target.value);
              }}
              rows={6}
              className="w-full rounded-md border border-slate-300 p-2 font-mono text-xs"
            />
          </label>
          <button
            type="button"
            disabled={!reply.trim() || paste.isPending}
            onClick={() => {
              send(reply);
            }}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-white disabled:opacity-60"
          >
            {t('readReply')}
          </button>
        </div>
      )}
      {paste.data && (
        <p role="status" className="text-xs text-emerald-700">
          {t('result', {
            completed: paste.data.completed,
            closed: paste.data.closed,
            blocked: paste.data.blocked,
            skipped: paste.data.skipped,
          })}
          {paste.data.ignored > 0 && ` ${t('ignored', { count: paste.data.ignored })}`}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(error)}
        </p>
      )}
    </section>
  );
}
