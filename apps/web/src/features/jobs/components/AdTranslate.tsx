import {
  googleTranslateUrl,
  sameLanguage,
  useJobTranslation,
  useMyApiKeys,
  useTranslateJob,
} from '@jobsearch/data';
import { ExternalLink, Languages, LoaderCircle, Lock, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';

const AI_KINDS = new Set(['ANTHROPIC', 'OPENAI', 'GEMINI', 'NOVA']);

/** The part of Chrome's built-in Translator API (desktop Chrome 138+) that we use. */
interface ChromeTranslator {
  translate: (text: string) => Promise<string>;
}
interface TranslatorApi {
  availability: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<string>;
  create: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<ChromeTranslator>;
}

/** Chrome's translator can wait a long time (or forever) for its language pack: give up then. */
export const BROWSER_WAIT_MS = { check: 3_000, translate: 20_000 };

/** The promise's value, or null if it takes longer than `ms`. */
function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, ms, null);
  });
  return Promise.race([promise, late]).finally(() => {
    clearTimeout(timer);
  });
}

function chromeTranslator(): TranslatorApi | null {
  const api = (globalThis as { Translator?: TranslatorApi }).Translator;
  return api ?? null;
}

/**
 * Translates on this computer with Chrome's own translator, line by line so the ad keeps its
 * layout. Null when this browser can't (another browser, a phone, or the language pair is
 * missing): then your AI is asked instead.
 */
export async function translateInBrowser(
  text: string,
  from: string | null,
  to: string,
): Promise<string | null> {
  const api = chromeTranslator();
  if (!api || !from) return null;
  try {
    const pair = { sourceLanguage: from.slice(0, 2), targetLanguage: to };
    const available = await within(api.availability(pair), BROWSER_WAIT_MS.check);
    if (available === null || available === 'unavailable') return null;
    const work = async () => {
      const translator = await api.create(pair);
      const lines = await Promise.all(
        text
          .split('\n')
          .map((line) => (line.trim() ? translator.translate(line) : Promise.resolve(line))),
      );
      return lines.join('\n');
    };
    return await within(work(), BROWSER_WAIT_MS.translate);
  } catch {
    return null;
  }
}

export interface AdTranslation {
  text: string;
  by: 'browser' | 'ai';
}

/**
 * "Translate" on the Ad tab: into the language the app is in. Chrome's built-in translator
 * first (free, on your computer), then your AI (saved, so each ad is translated once), then a
 * Google Translate link. Scores and kits keep using the original ad.
 */
export function AdTranslate({
  jobId,
  description,
  adLanguage,
  onChange,
}: {
  jobId: string;
  description: string;
  /** The ad's language (ISO 639-1), when known. */
  adLanguage: string | null;
  /** The text to show instead of the ad, or null for the original. */
  onChange: (translation: AdTranslation | null) => void;
}) {
  const t = useTranslations('Jobs.ad');
  const errorText = useErrorText();
  const locale = useLocale();
  const [shown, setShown] = useState<AdTranslation | null>(null);
  const [busy, setBusy] = useState(false);
  // Read only on a tap: most ads are never translated.
  const saved = useJobTranslation(jobId, locale, false);
  const translate = useTranslateJob(jobId, locale);
  const keys = useMyApiKeys().data;

  if (sameLanguage(adLanguage, locale)) return null;
  // Without Chrome's translator only your AI can translate: locked until you add a key. The
  // Google Translate link still works.
  const locked = !!keys && !chromeTranslator() && !keys.some((key) => AI_KINDS.has(key.kind));

  const show = (next: AdTranslation | null) => {
    setShown(next);
    onChange(next);
  };

  const start = async () => {
    setBusy(true);
    try {
      // An AI translation saved earlier costs nothing to show again.
      const old = (await saved.refetch()).data;
      if (old) {
        show({ text: old.text, by: 'ai' });
        return;
      }
      const local = await translateInBrowser(description, adLanguage, locale);
      if (local !== null) {
        show({ text: local, by: 'browser' });
        return;
      }
      const result = await translate.mutateAsync().catch(() => null);
      if (result) show({ text: result.text, by: 'ai' });
    } finally {
      setBusy(false);
    }
  };

  const language = t(`lang.${locale === 'de' ? 'de' : 'en'}`);

  if (shown) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-700">
          {shown.by === 'browser' ? t('byBrowser', { language }) : t('byAi', { language })}
        </span>
        <Tip text={t('originalTip')}>
          <button
            type="button"
            onClick={() => {
              show(null);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Icon icon={Undo2} />
            {t('original')}
          </button>
        </Tip>
      </span>
    );
  }

  if (locked) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <Tip text={t('lockedTip')}>
          <button
            type="button"
            disabled
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-semibold text-slate-400"
          >
            <Icon icon={Lock} className="text-amber-600" />
            {t('translate')}
          </button>
        </Tip>
        <Link href="/settings?tab=keys" className="font-semibold text-amber-800 underline">
          {t('addKey')}
        </Link>
        <a
          href={googleTranslateUrl(description, locale)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-slate-800 underline"
        >
          {t('google')}
          <Icon icon={ExternalLink} />
        </a>
      </span>
    );
  }

  return (
    <span className="flex flex-wrap items-center gap-2">
      <Tip text={t('translateTip', { language })}>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            void start();
          }}
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <Icon icon={busy ? LoaderCircle : Languages} className={busy ? 'animate-spin' : ''} />
          {busy ? t('translating') : t('translate')}
        </button>
      </Tip>
      {translate.error !== null && !busy && (
        <span role="alert" className="flex flex-wrap items-center gap-2 text-red-700">
          {errorText(translate.error)}
          <Tip text={t('googleTip')}>
            <a
              href={googleTranslateUrl(description, locale)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-slate-800 underline"
            >
              {t('google')}
              <Icon icon={ExternalLink} />
            </a>
          </Tip>
        </span>
      )}
    </span>
  );
}
