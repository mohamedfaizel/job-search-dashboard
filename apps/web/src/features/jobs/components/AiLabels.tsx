import { useMe, useTestAiConnection } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { GuideActions } from '../../../components/GuideTip';
import { OpensElsewhere } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import type { AiState } from '../../../lib/ai-status';
import { markKeyFailed, noteAiResult, useAiState } from '../../../lib/ai-status';
import { useMatcherText } from '../../../lib/matcher-text';

const TAG = {
  chat: 'text-amber-500',
  ai: 'text-violet-600',
  off: 'text-slate-400',
} as const;

/**
 * Who does the work, as a small ✦: yellow is an AI chat you paste into (Claude, ChatGPT…),
 * purple uses AI credits (Resume-Matcher with your own AI key), grey when that is off.
 * Our own free checks get no mark. The tooltip says it in words; screen readers read the
 * label of the thing it sits on instead.
 */
export function AiTag({ kind }: { kind: keyof typeof TAG }) {
  const t = useTranslations('Jobs.aiLabels');
  return (
    <Tip text={t(`${kind}Hint`)}>
      <span aria-hidden="true" className={`inline-block text-sm leading-none ${TAG[kind]}`}>
        ✦
      </span>
    </Tip>
  );
}

/** The AI credits mark: purple when the AI parts can run, grey when they can't. */
export function AiStateTag() {
  const state = useAiState();
  return <AiTag kind={state === 'on' ? 'ai' : 'off'} />;
}

/**
 * Why the AI parts are off, and what to do: test the key again (one tiny message) or open
 * Settings > API keys. The free parts (Fit, Missing keywords) keep working.
 */
export function AiOffNote({ state, compact = false }: { state: AiState; compact?: boolean }) {
  const t = useTranslations('Jobs.aiLabels');
  const test = useTestAiConnection();
  const { data: me } = useMe();
  const text = useMatcherText();
  if (state === 'on') return null;
  // How to set Resume-Matcher up or start it is for admins; everyone else reads it's not there now.
  const serverSide = state === 'notSetUp' || state === 'notRunning';
  const reason = serverSide && me?.role !== 'ADMIN' ? 'unavailable' : state;
  return (
    <div
      role="note"
      className={`space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 ${compact ? 'px-2.5 py-2 text-xs' : 'px-3 py-2.5 text-sm'}`}
    >
      <p>
        <b>{t('offTitle')}</b> {t(`offReason.${reason}`)} {t('freeStillWorks')}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {state === 'keyFailed' && (
          <Tip text={t('testHint')}>
            <button
              type="button"
              disabled={test.isPending}
              onClick={() => {
                test.mutate(undefined, {
                  onSuccess: (result) => {
                    if (result.aiConfigured && result.aiHealthy) noteAiResult(true);
                    else markKeyFailed(result.message);
                  },
                });
              }}
              className="h-7 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60"
            >
              {test.isPending ? t('testing') : t('test')}
            </button>
          </Tip>
        )}
        {/* Key problems: the guide's buttons (Settings › API keys, a free Gemini key). */}
        {state === 'noKey' || state === 'keyFailed' ? (
          <GuideActions id="aiKey" />
        ) : (
          <a
            href="/settings?tab=keys"
            target="_blank"
            rel="noreferrer"
            className="text-xs font-medium text-brand-700 hover:underline"
          >
            {t('openSettings')}
            <OpensElsewhere />
          </a>
        )}
        {test.data && !(test.data.aiConfigured && test.data.aiHealthy) && (
          <span className="basis-full break-words text-xs text-red-700">
            {text.status(test.data, me?.role === 'ADMIN')} {text.detail(test.data.error)}
          </span>
        )}
      </div>
    </div>
  );
}
