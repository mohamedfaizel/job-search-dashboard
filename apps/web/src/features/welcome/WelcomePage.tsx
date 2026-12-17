'use client';

import type { Profile, GuideId } from '@jobsearch/data';
import {
  useFinishOnboarding,
  useMe,
  useMyApiKeys,
  useMyPoolKey,
  useMyProfile,
  useSetupProgress,
} from '@jobsearch/data';
import { Circle, CircleCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { GuideTip } from '../../components/GuideTip';
import { Icon } from '../../components/Icon';
import { SetupChecklist } from '../../components/SetupChecklist';
import { useErrorText } from '../../i18n/useErrorText';
import { ResumeUpload } from '../resume/components/ResumeUpload';
import type { Step } from '../resume/components/Steps';
import { StepBar } from '../resume/components/Steps';
import { AiKeys, JobHunterKeys } from '../settings/components/ApiKeys';
import { markWhatsNewSeen } from './whats-new-seen';
import { WhatsNext } from './WhatsNext';

type WelcomeStep = 'key' | 'ai' | 'resume' | 'done';
const STEPS: WelcomeStep[] = ['key', 'ai', 'resume', 'done'];

const NEXT =
  'rounded-md bg-brand-400 px-4 py-2 text-sm font-semibold text-black hover:bg-brand-300 disabled:opacity-50';
const PLAIN =
  'rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';

/** The My profile > Personal fields an upload can fill, as "Name", "Phone"... */
const FILLED_FIELDS = [
  ['firstName', 'name'],
  ['headline', 'headline'],
  ['phone', 'phone'],
  ['linkedinUrl', 'linkedin'],
  ['githubUrl', 'github'],
  ['websiteUrl', 'website'],
] as const;

/**
 * The first time you log in: 1. your job data (JobHunter) key, so imports work (a new account
 * often has one lent from the Key pool already); 2. your AI key, for the AI score and ready
 * kits; 3. your resume, which also fills My profile > Personal where it is empty; 4. done, with
 * what to try next. You can skip any step, and finishing or skipping means it never shows again.
 */
export function WelcomePage() {
  const t = useTranslations('Welcome');
  const errorText = useErrorText();
  const router = useRouter();
  const { data: me } = useMe();
  const keys = useMyApiKeys();
  const pool = useMyPoolKey();
  const profile = useMyProfile();
  const finish = useFinishOnboarding();
  const [step, setStep] = useState<WelcomeStep>('key');
  const [uploaded, setUploaded] = useState<Profile | null>(null);

  const steps: Step<WelcomeStep>[] = STEPS.map((id) => ({ id, label: t(`steps.${id}`) }));
  const ownKey = keys.data?.find((k) => k.kind === 'JOBHUNTER') ?? null;
  // A key lent from the Key pool counts too: since sign-up most new accounts have one.
  const lent = !ownKey && pool.data?.state === 'APPROVED';
  const key = !!ownKey || lent;
  const aiKey = !!keys.data?.some((k) => k.kind === (me?.aiProvider ?? 'ANTHROPIC'));
  const resume = uploaded ?? profile.data ?? null;
  const done = (href: string) => {
    finish.mutate(undefined, {
      onSuccess: () => {
        // The last step showed the same tiles as What's new on My Jobs.
        markWhatsNewSeen();
        router.replace(href);
      },
    });
  };

  return (
    <section aria-labelledby="welcome-title" className="mx-auto max-w-2xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 id="welcome-title" className="text-xl font-semibold text-slate-900">
            {t('title', { name: me?.name ?? '' })}
          </h1>
          <p className="text-sm text-slate-600">{t('intro')}</p>
        </div>
        <button
          type="button"
          disabled={finish.isPending}
          onClick={() => {
            done('/jobs');
          }}
          className="text-sm text-slate-600 underline hover:text-slate-800"
        >
          {t('skipAll')}
        </button>
      </div>
      <StepBar
        steps={steps}
        current={step}
        onSelect={setStep}
        // A skipped step gets no ✓.
        isDone={(id) =>
          id === 'key' ? key : id === 'ai' ? aiKey : id === 'resume' && !!resume?.resumeFileName
        }
      />

      {step === 'key' && (
        <div className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">{t('key.title')}</h2>
            <p className="text-sm text-slate-600">
              {t('key.where')}{' '}
              <a
                href="https://jobspipe.dev"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-slate-900 underline"
              >
                {t('key.whereLink')}
              </a>
            </p>
          </div>
          {keys.isPending ? (
            <p className="text-sm text-slate-600">{t('loading')}</p>
          ) : keys.isError ? (
            <p role="alert" className="text-sm text-red-700">
              {errorText(keys.error)}
            </p>
          ) : (
            <JobHunterKeys saved={ownKey} link={false} />
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={key ? NEXT : PLAIN}
              onClick={() => {
                setStep('ai');
              }}
            >
              {key ? t('next') : t('skip')}
            </button>
          </div>
        </div>
      )}

      {step === 'ai' && (
        <div className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">{t('ai.title')}</h2>
            <p className="text-sm text-slate-600">{t('ai.intro')}</p>
          </div>
          {keys.data && <AiKeys keys={keys.data} matcher={false} />}
          <p className="text-sm text-slate-600">{t('ai.noKey')}</p>
          <div className="flex justify-between gap-2">
            <button
              type="button"
              className={PLAIN}
              onClick={() => {
                setStep('key');
              }}
            >
              ‹ {t('back')}
            </button>
            <button
              type="button"
              className={aiKey ? NEXT : PLAIN}
              onClick={() => {
                setStep('resume');
              }}
            >
              {aiKey ? t('next') : t('skip')}
            </button>
          </div>
        </div>
      )}

      {step === 'resume' && (
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">{t('resume.title')}</h2>
            <p className="text-sm text-slate-600">{t('resume.intro')}</p>
          </div>
          <ResumeUpload fileName={resume?.resumeFileName ?? null} onUploaded={setUploaded} />
          {uploaded && <Filled profile={uploaded} />}
          <div className="flex justify-between gap-2">
            <button
              type="button"
              className={PLAIN}
              onClick={() => {
                setStep('ai');
              }}
            >
              ‹ {t('back')}
            </button>
            <button
              type="button"
              className={resume?.resumeFileName ? NEXT : PLAIN}
              onClick={() => {
                setStep('done');
              }}
            >
              {resume?.resumeFileName ? t('next') : t('skip')}
            </button>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-900">{t('done.title')}</h2>
          <ul className="space-y-1.5 text-sm">
            <Check
              ok={key}
              text={
                lent
                  ? t('done.poolKey', { limit: pool.data?.limit ?? 0 })
                  : key
                    ? t('done.key')
                    : t('done.noKey')
              }
              guide="jobsPipeKey"
            />
            <Check ok={aiKey} text={aiKey ? t('done.aiKey') : t('done.noAiKey')} guide="aiKey" />
            <Check
              ok={!!resume?.resumeFileName}
              text={resume?.resumeFileName ? t('done.resume') : t('done.noResume')}
            />
          </ul>
          <p className="text-sm text-slate-600">{t('done.later')}</p>
          {/* The same steps as the gold ring in the header, with "Do it" for each open one. */}
          <SetupSteps />
          <h3 className="pt-1 font-semibold text-slate-900">{t('whatsNext.title')}</h3>
          <WhatsNext onGo={done} />
          {finish.isError && (
            <p role="alert" className="text-sm text-red-700">
              {errorText(finish.error)}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={finish.isPending}
              className={PLAIN}
              onClick={() => {
                done('/profile');
              }}
            >
              {t('done.profile')}
            </button>
            <button
              type="button"
              disabled={finish.isPending}
              className={NEXT}
              onClick={() => {
                done(key ? '/jobs/add' : '/jobs');
              }}
            >
              {key ? t('done.addJobs') : t('done.jobs')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function Check({ ok, text, guide }: { ok: boolean; text: string; guide?: GuideId }) {
  return (
    <li className="flex items-start gap-2">
      <span aria-hidden className={ok ? 'text-emerald-700' : 'text-slate-400'}>
        <Icon icon={ok ? CircleCheck : Circle} size="xs" />
      </span>
      <span className={ok ? 'text-slate-900' : 'text-slate-600'}>
        {text} {!ok && guide && <GuideTip id={guide} />}
      </span>
    </li>
  );
}

/** What the upload put into My profile > Personal. */
function Filled({ profile }: { profile: Profile }) {
  const t = useTranslations('Welcome.resume');
  const found = FILLED_FIELDS.filter(([field]) => !!profile[field]);
  if (!found.length) return null;
  return (
    <div role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">
      <p className="font-medium">{t('filled')}</p>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {found.map(([field, label]) => (
          <li key={field} className="rounded-full bg-white px-2.5 py-0.5 ring-1 ring-emerald-200">
            {t(`fields.${label}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** All set-up steps, as the header ring shows them. */
function SetupSteps() {
  const t = useTranslations('Common.setup');
  const { progress, loading } = useSetupProgress();
  if (loading) return null;
  return (
    <section aria-labelledby="welcome-setup">
      <h3 id="welcome-setup" className="font-semibold text-slate-900">
        {t('title')}{' '}
        <span className="font-normal text-slate-500">
          {t('count', { done: progress.done, total: progress.total })}
        </span>
      </h3>
      <SetupChecklist steps={progress.steps} />
    </section>
  );
}
