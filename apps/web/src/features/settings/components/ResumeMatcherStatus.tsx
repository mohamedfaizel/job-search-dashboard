import {
  useIsSyncingResume,
  useMe,
  useMyMatcherResume,
  useResumeMatcherStatus,
  useSyncResumeToMatcher,
  useTestAiConnection,
} from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { InfoTip } from '../../../components/InfoTip';
import { AgainIcon, PlayIcon } from '../../../components/RowIcons';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { markKeyFailed, noteAiResult } from '../../../lib/ai-status';
import { useMatcherText } from '../../../lib/matcher-text';
import { chip, keyLine, rowButtons, rowMiddle, rowName } from './SettingRow';

/**
 * Shows whether Resume-Matcher, which scores jobs against your resume with your AI key, is
 * ready to use. Sits under the AI key in Settings > API keys.
 */
export function ResumeMatcherStatus() {
  const errorText = useErrorText();
  const t = useTranslations('Settings.matcher');
  const status = useResumeMatcherStatus();
  const testAi = useTestAiConnection();
  // The test result lives on the mutation, so the regular status refresh doesn't hide it.
  const aiResult = testAi.data;
  const ready = status.data?.reachable ?? false;
  // "Not running" is the admin's to fix; everyone else just reads that it's not available.
  const isAdmin = useMe().data?.role === 'ADMIN';
  const text = useMatcherText();

  const label = status.isPending
    ? t('checking')
    : ready
      ? t('running')
      : isAdmin
        ? t('notRunning')
        : t('unavailable');

  return (
    <section data-key-row aria-labelledby="rm-status-title" className="space-y-1.5 py-2.5">
      {/* One line, like a key: name and ⓘ, status, your resume's state, then ▶ Test AI. */}
      <div className={keyLine}>
        <span className={rowName}>
          <h3 id="rm-status-title" className="text-sm font-semibold text-slate-900">
            Resume-Matcher
          </h3>
          <InfoTip label="Resume-Matcher" text={`${t('intro')} ${t('testHint')}`} />
        </span>
        <span
          className={`${chip} ${
            ready ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700'
          }`}
        >
          {label}
        </span>
        <div className={rowMiddle}>{ready && <MatcherResumePanel />}</div>
        <div className={rowButtons}>
          {ready && (
            <TipButton
              tip={testAi.isPending ? t('testing') : t('test')}
              tone="plain"
              disabled={testAi.isPending}
              onClick={() => {
                testAi.mutate(undefined, {
                  // The job popup turns its AI parts off (or on again) from this result.
                  onSuccess: (result) => {
                    if (result.aiConfigured && result.aiHealthy) noteAiResult(true);
                    else markKeyFailed(result.message);
                  },
                });
              }}
            >
              <PlayIcon />
            </TipButton>
          )}
        </div>
      </div>
      {status.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t('checkFailed', { error: errorText(status.error) })}
        </p>
      ) : (
        // "It is running" says nothing the chip doesn't, so only other news gets a line.
        status.data &&
        (!ready || status.data.error) && (
          <Sentence
            text={text.status(status.data, isAdmin)}
            detail={text.detail(status.data.error)}
          />
        )
      )}
      {/* aria-live reads the result out to screen readers when it arrives. */}
      <div aria-live="polite">
        {aiResult && (
          <Sentence
            className={aiResult.aiHealthy ? 'text-emerald-700' : 'text-red-700'}
            text={text.status(aiResult, isAdmin)}
            detail={text.detail(aiResult.error)}
          />
        )}
        {testAi.isError && <p className="text-sm text-red-700">{errorText(testAi.error)}</p>}
      </div>
    </section>
  );
}

/** Your resume's copy inside Resume-Matcher: what it has, and a button to send it again. */
function MatcherResumePanel() {
  const errorText = useErrorText();
  const t = useTranslations('Settings.matcher');
  const resume = useMyMatcherResume();
  const sync = useSyncResumeToMatcher();
  // Also true when the upload above started the send.
  const syncing = useIsSyncingResume();
  const state = resume.data?.state;
  const text = useMatcherText();

  return (
    <>
      {state && (
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
            state === 'READY'
              ? 'bg-emerald-50 text-emerald-700'
              : state === 'FAILED'
                ? 'bg-red-50 text-red-700'
                : 'bg-amber-50 text-amber-800'
          }`}
        >
          <span className="sr-only">{t('yourResume')}: </span>
          {t(`states.${state}`)}
        </span>
      )}
      <div aria-live="polite" className="min-w-0 flex-1 text-xs">
        {syncing ? (
          <p className="text-slate-700">{t('sending')}</p>
        ) : resume.isError ? (
          <p className="text-red-700">{errorText(resume.error)}</p>
        ) : (
          resume.data && (
            <Sentence
              className={state === 'FAILED' ? 'text-red-700' : 'text-slate-600'}
              text={text.resume(resume.data)}
              detail={text.detail(resume.data.error)}
              small
            />
          )
        )}
        {sync.isError && !syncing && <p className="text-red-700">{errorText(sync.error)}</p>}
      </div>
      {state && state !== 'NO_FILE' && (
        <TipButton
          tip={state === 'NOT_SENT' ? t('send') : t('sendAgain')}
          tone="plain"
          disabled={syncing}
          onClick={() => {
            sync.mutate();
          }}
        >
          <AgainIcon />
        </TipButton>
      )}
    </>
  );
}

/** One translated sentence, with the raw (English) error in small print under it. */
function Sentence({
  text,
  detail,
  className = 'text-slate-700',
  small = false,
}: {
  text: string;
  detail: string | null;
  className?: string;
  small?: boolean;
}) {
  return (
    <div className={`${small ? 'text-xs' : 'text-sm'} ${className}`}>
      <p>{text}</p>
      {detail && <p className="mt-0.5 break-words text-xs opacity-80">{detail}</p>}
    </div>
  );
}
