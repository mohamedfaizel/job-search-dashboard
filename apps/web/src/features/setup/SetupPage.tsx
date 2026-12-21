'use client';

import type { AiProvider, Profile } from '@jobsearch/data';
import {
  KEY_GUIDE,
  KEY_SIGNUP,
  MUST_STEPS,
  PERSONAL_FIELDS,
  profileToInput,
  RESUME_LANGUAGES,
  useFinishOnboarding,
  useMe,
  useMyApiKeys,
  useMyProfile,
  useSaveApiKey,
  useSetAiProvider,
  useUpdateProfile,
  useUploadResume,
} from '@jobsearch/data';
import { Check, ExternalLink, FileUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useId, useState } from 'react';
import { GuideTip } from '../../components/GuideTip';
import { Icon } from '../../components/Icon';
import { Tip } from '../../components/Tip';
import { useErrorText } from '../../i18n/useErrorText';
import { useLanguageName } from '../profile/components/useLanguageName';
import { markWhatsNewSeen } from '../welcome/whats-new-seen';

type MustStep = (typeof MUST_STEPS)[number];

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT =
  '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** The AIs you can pick, Gemini first: it costs nothing to start. */
export const SETUP_AIS: readonly AiProvider[] = ['GEMINI', 'ANTHROPIC', 'OPENAI', 'NOVA'];

const GOLD =
  'inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-400 px-4 text-sm font-semibold text-black hover:bg-brand-300 disabled:opacity-50';
const PLAIN =
  'inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const BOX =
  'h-9 w-full rounded-lg border bg-white px-2.5 text-sm text-slate-900 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 focus:outline-none';

/** The details step's fields, in the order of the 3-column grid. */
const DETAIL_FIELDS = [
  'firstName',
  'lastName',
  'targetRole',
  'address',
  'phone',
  'workPermit',
] as const;
type DetailField = (typeof DETAIL_FIELDS)[number] | 'languages';
type Details = Record<DetailField, string>;

function detailsOf(profile: Profile | null | undefined): Details {
  return {
    firstName: profile?.firstName ?? '',
    lastName: profile?.lastName ?? '',
    targetRole: profile?.targetRoles[0] ?? '',
    address: profile?.address ?? '',
    phone: profile?.phone ?? '',
    workPermit: profile?.workPermit ?? '',
    languages: (profile?.languages ?? []).join(', '),
  };
}

/** A field the set-up step needs (the personal step of the ring) and that is still empty. */
const needed = (details: Details, field: DetailField) =>
  (PERSONAL_FIELDS as readonly string[]).includes(field) && !details[field].trim();

/** The first must-do step that is not done yet, so a reload carries on where you left. */
function firstOpen(profile: Profile | null | undefined): MustStep {
  if (!profile?.resumeFileName && !profile?.resumeText.trim()) return 'resume';
  const details = detailsOf(profile);
  return [...DETAIL_FIELDS, 'languages' as const].some((f) => needed(details, f))
    ? 'personal'
    : 'ai';
}

/**
 * The set-up a new account must do before My Jobs opens: 1. upload your resume, 2. check the
 * details read from it, 3. add an AI key (Gemini to start; "Skip for now" is allowed). The rest of
 * the set-up waits in the ring in the header. Replaces the old Welcome page.
 */
export function SetupPage() {
  const t = useTranslations('Setup');
  const profile = useMyProfile();
  if (profile.isPending) return <p className="text-sm text-slate-600">{t('loading')}</p>;
  return <SetupSteps start={firstOpen(profile.data)} />;
}

/**
 * The three steps. The first one is picked once, from the profile when the page opened: a new
 * upload must not skip you past the step you are looking at.
 */
function SetupSteps({ start }: { start: MustStep }) {
  const t = useTranslations('Setup');
  const errorText = useErrorText();
  const router = useRouter();
  const profile = useMyProfile();
  const finish = useFinishOnboarding();
  const [current, setStep] = useState<MustStep>(start);
  const index = MUST_STEPS.indexOf(current);

  const done = () => {
    finish.mutate(undefined, {
      onSuccess: () => {
        markWhatsNewSeen();
        router.replace('/jobs');
      },
    });
  };

  return (
    <section
      aria-labelledby="setup-title"
      className="mx-auto max-w-3xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <header className="flex flex-wrap items-center gap-3 bg-slate-900 px-4 py-2.5 text-white">
        <h1 id="setup-title" className="text-sm font-semibold text-brand-400">
          {t('title')}
        </h1>
        <ol aria-label={t('stepsLabel')} className="ml-auto flex items-center gap-1.5 text-xs">
          {MUST_STEPS.map((id, i) => (
            <li key={id} className="flex items-center gap-1.5">
              {i > 0 && (
                <span aria-hidden className="text-slate-500">
                  ›
                </span>
              )}
              <span
                aria-current={id === current ? 'step' : undefined}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                  id === current
                    ? 'bg-brand-400 font-semibold text-black'
                    : i < index
                      ? 'text-emerald-300'
                      : 'text-slate-400'
                }`}
              >
                {i < index ? <Icon icon={Check} size="xs" /> : <span>{i + 1}</span>}
                {t(`steps.${id}`)}
              </span>
            </li>
          ))}
        </ol>
      </header>
      {current === 'resume' && (
        <ResumeStep
          profile={profile.data ?? null}
          onNext={() => {
            setStep('personal');
          }}
        />
      )}
      {current === 'personal' && (
        <DetailsStep
          profile={profile.data ?? null}
          onBack={() => {
            setStep('resume');
          }}
          onNext={() => {
            setStep('ai');
          }}
        />
      )}
      {current === 'ai' && (
        <AiStep
          finishing={finish.isPending}
          onBack={() => {
            setStep('personal');
          }}
          onDone={done}
        />
      )}
      {finish.isError && (
        <p role="alert" className="px-5 pb-3 text-sm text-red-700">
          {errorText(finish.error)}
        </p>
      )}
    </section>
  );
}

/** One step's body: the same height for all three, with the buttons pinned to the bottom. */
function StepBody({
  title,
  intro,
  children,
  buttons,
}: {
  title: string;
  intro: string;
  children: ReactNode;
  buttons: ReactNode;
}) {
  return (
    <div className="flex min-h-[310px] flex-col gap-3 p-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <p className="text-sm text-slate-600">{intro}</p>
      </div>
      <div className="flex-1 space-y-3">{children}</div>
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
        {buttons}
      </div>
    </div>
  );
}

function ResumeStep({ profile, onNext }: { profile: Profile | null; onNext: () => void }) {
  const t = useTranslations('Setup.resume');
  const common = useTranslations('Setup');
  const errorText = useErrorText();
  const languageName = useLanguageName();
  const upload = useUploadResume();
  const update = useUpdateProfile();
  const inputId = useId();
  const [tooBig, setTooBig] = useState(false);
  const [dragging, setDragging] = useState(false);
  const read = upload.data ?? profile;
  const hasResume = !!read?.resumeFileName || !!read?.resumeText.trim();

  const send = (file: File | undefined) => {
    if (!file) return;
    upload.reset();
    setTooBig(file.size > MAX_BYTES);
    if (file.size > MAX_BYTES) return;
    upload.mutate(file);
  };

  return (
    <StepBody
      title={t('title')}
      intro={t('intro')}
      buttons={
        <>
          <span />
          <Tip text={hasResume ? common('nextTip') : t('needFile')}>
            <button type="button" disabled={!hasResume} onClick={onNext} className={GOLD}>
              {common('next')} ›
            </button>
          </Tip>
        </>
      }
    >
      {/* Dropping a file is a shortcut; the file box inside works with the keyboard. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <label
        htmlFor={inputId}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => {
          setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          send(event.dataTransfer.files[0]);
        }}
        className={`flex cursor-pointer flex-wrap items-center gap-3 rounded-lg border-2 border-dashed px-4 py-4 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500 ${
          dragging ? 'border-amber-600 bg-brand-100' : 'border-brand-400 bg-brand-50'
        }`}
      >
        <Icon icon={FileUp} size="md" className="text-amber-700" />
        <span className="flex-1 text-slate-800">{upload.isPending ? t('reading') : t('drop')}</span>
        <span className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-semibold text-brand-400">
          {t('choose')}
        </span>
        <input
          id={inputId}
          type="file"
          accept={ACCEPT}
          disabled={upload.isPending}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            send(file);
          }}
        />
      </label>
      <p className="text-xs text-slate-500">{t('hint')}</p>
      {read && hasResume && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          <Icon icon={Check} />
          <span className="min-w-0 flex-1 truncate font-medium">
            {read.resumeFileName ?? t('typed')}
          </span>
          <span>{t('read', { skills: read.skills.length })}</span>
          <label className="flex items-center gap-1.5 text-slate-700">
            <span className="text-xs">{t('language')}</span>
            <select
              value={read.resumeLanguage}
              disabled={update.isPending}
              onChange={(event) => {
                update.mutate({ ...profileToInput(read), resumeLanguage: event.target.value });
              }}
              className="h-8 rounded-md border border-slate-300 bg-white px-2 text-sm"
            >
              {Object.keys(RESUME_LANGUAGES).map((code) => (
                <option key={code} value={code}>
                  {languageName(code)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {(tooBig || upload.isError) && (
        <p role="alert" className="text-sm text-red-700">
          {tooBig ? t('tooBig') : errorText(upload.error)}
        </p>
      )}
    </StepBody>
  );
}

function DetailsStep({
  profile,
  onBack,
  onNext,
}: {
  profile: Profile | null;
  onBack: () => void;
  onNext: () => void;
}) {
  const t = useTranslations('Setup.details');
  const common = useTranslations('Setup');
  const errorText = useErrorText();
  const update = useUpdateProfile();
  const [details, setDetails] = useState<Details>(() => detailsOf(profile));
  const open = [...DETAIL_FIELDS, 'languages' as const].filter((f) => needed(details, f));

  const save = () => {
    if (!profile) return;
    const role = details.targetRole.trim();
    update.mutate(
      {
        ...profileToInput(profile),
        firstName: details.firstName.trim(),
        lastName: details.lastName.trim(),
        address: details.address.trim(),
        phone: details.phone.trim(),
        workPermit: details.workPermit.trim(),
        targetRoles: role
          ? [role, ...profile.targetRoles.filter((r) => r !== role)]
          : profile.targetRoles,
        languages: details.languages
          .split(/[,;\n]/)
          .map((l) => l.trim())
          .filter(Boolean),
      },
      { onSuccess: onNext },
    );
  };

  const field = (name: DetailField, wide = false) => {
    const missing = needed(details, name);
    return (
      <label key={name} className={`block space-y-1 ${wide ? 'sm:col-span-3' : ''}`}>
        <span className="block text-xs font-medium text-slate-700">{t(`fields.${name}`)}</span>
        <input
          id={`setup-${name}`}
          value={details[name]}
          list={name === 'workPermit' ? 'setup-permits' : undefined}
          placeholder={t(`placeholders.${name}`)}
          aria-invalid={missing || undefined}
          onChange={(event) => {
            setDetails({ ...details, [name]: event.target.value });
          }}
          className={`${BOX} ${missing ? 'border-amber-500 bg-brand-50' : 'border-slate-300'}`}
        />
      </label>
    );
  };

  return (
    <StepBody
      title={t('title')}
      intro={t('intro')}
      buttons={
        <>
          <button type="button" onClick={onBack} className={PLAIN}>
            ‹ {common('back')}
          </button>
          <span className="flex items-center gap-2">
            {open.length > 0 && (
              <span className="text-xs text-amber-800">{t('left', { count: open.length })}</span>
            )}
            <Tip text={open.length ? t('fillGold') : common('nextTip')}>
              <button
                type="button"
                disabled={open.length > 0 || update.isPending}
                onClick={save}
                className={GOLD}
              >
                {common('next')} ›
              </button>
            </Tip>
          </span>
        </>
      }
    >
      <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-3">
        {DETAIL_FIELDS.map((name) => field(name))}
        {field('languages', true)}
      </div>
      <datalist id="setup-permits">
        {(['eu', 'blueCard', 'visa', 'needVisa'] as const).map((id) => (
          <option key={id} value={t(`permits.${id}`)} />
        ))}
      </datalist>
      {update.isError && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(update.error)}
        </p>
      )}
    </StepBody>
  );
}

function AiStep({
  finishing,
  onBack,
  onDone,
}: {
  finishing: boolean;
  onBack: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('Setup.ai');
  const common = useTranslations('Setup');
  const names = useTranslations('Settings.keys.list.names');
  const errorText = useErrorText();
  const { data: me } = useMe();
  const keys = useMyApiKeys();
  const saveKey = useSaveApiKey();
  const setProvider = useSetAiProvider();
  const [ai, setAi] = useState<AiProvider>(me?.aiProvider ?? 'GEMINI');
  const [value, setValue] = useState('');
  const saved = keys.data?.find((k) => k.kind === ai);
  const name = names(ai);

  const save = () => {
    saveKey.mutate(
      { kind: ai, value: value.trim() },
      {
        onSuccess: () => {
          setValue('');
          if (me?.aiProvider !== ai) setProvider.mutate(ai);
        },
      },
    );
  };

  return (
    <StepBody
      title={t('title')}
      intro={t('intro')}
      buttons={
        <>
          <button type="button" onClick={onBack} className={PLAIN}>
            ‹ {common('back')}
          </button>
          <span className="flex items-center gap-2">
            {!saved && (
              <Tip text={t('skipTip')}>
                <button type="button" disabled={finishing} onClick={onDone} className={PLAIN}>
                  {t('skip')}
                </button>
              </Tip>
            )}
            <Tip text={saved ? t('finishTip') : t('needKey')}>
              <button
                type="button"
                disabled={!saved || finishing}
                onClick={onDone}
                className={GOLD}
              >
                {t('finish')} ›
              </button>
            </Tip>
          </span>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (value.trim()) save();
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <label className="w-40 space-y-1">
          <span className="block text-xs font-medium text-slate-700">{t('picker')}</span>
          <select
            value={ai}
            onChange={(event) => {
              setAi(event.target.value as AiProvider);
            }}
            className={`${BOX} border-slate-300`}
          >
            {SETUP_AIS.map((id) => (
              <option key={id} value={id}>
                {names(id)}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-56 flex-1 space-y-1">
          <span className="block text-xs font-medium text-slate-700">
            {t('keyLabel', { name })}
          </span>
          <input
            type="password"
            autoComplete="off"
            value={value}
            placeholder={saved ? t('savedPlaceholder', { last4: saved.last4 }) : t('placeholder')}
            onChange={(event) => {
              setValue(event.target.value);
            }}
            className={`${BOX} border-slate-300`}
          />
        </label>
        <Tip text={t('saveTip', { name })}>
          <button type="submit" disabled={!value.trim() || saveKey.isPending} className={GOLD}>
            <Icon icon={Check} />
            {t('save')}
          </button>
        </Tip>
      </form>
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <a
          href={KEY_SIGNUP[ai]}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-medium text-amber-800 underline hover:text-amber-900"
        >
          {t('getKey', { name })}
          <Icon icon={ExternalLink} size="xs" />
        </a>
        <GuideTip id={KEY_GUIDE[ai]} />
      </p>
      {saved && (
        <p
          role="status"
          className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          <Icon icon={Check} />
          {t('saved', { name, last4: saved.last4 })}
        </p>
      )}
      <p className="text-xs text-slate-500">{t('why')}</p>
      {(saveKey.isError || setProvider.isError) && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(saveKey.error ?? setProvider.error)}
        </p>
      )}
    </StepBody>
  );
}
