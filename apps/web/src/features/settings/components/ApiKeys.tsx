import type { AiProvider, ApiKey, ApiKeyKind } from '@jobsearch/data';
import {
  KEY_GUIDE,
  KEY_SIGNUP,
  useDeleteApiKey,
  useMe,
  useSaveApiKey,
  useSetAiBackup,
  useSetAiProvider,
  useSetApiKeyLimit,
  useSetApiKeyModel,
  useTestApiKey,
} from '@jobsearch/data';
import { Check, ExternalLink, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { KeyboardEvent, ReactNode } from 'react';
import { useId, useState } from 'react';
import { GuideTip } from '../../../components/GuideTip';
import { Icon } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';
import { BinIcon, OutIcon, PencilIcon, PlayIcon } from '../../../components/RowIcons';
import { Tip } from '../../../components/Tip';
import { TipButton, TipLink } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { AI_CHATS } from '../../../lib/ai-chat';
import { noteAiResult } from '../../../lib/ai-status';
import { JobHunterKey } from './PoolKeyRequest';
import { ResumeMatcherStatus } from './ResumeMatcherStatus';
import { StatusMark, SwitchRow, keyLine, rowButtons, rowMiddle, rowName } from './SettingRow';

/** A small grey group title over a few key rows: "JOB SOURCES", "AI", "PEOPLE FINDER". */
const groupTitle = 'text-xs font-bold tracking-wide text-slate-600 uppercase';
const button =
  'rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60';

/** The model used when the box is empty (the server has the same defaults), and a few others. */
export const MODELS: Record<AiProvider, { default: string; more: string[] }> = {
  ANTHROPIC: { default: 'claude-sonnet-5-5', more: ['claude-haiku-5-5', 'claude-opus-5-5'] },
  OPENAI: { default: 'gpt-5-mini', more: ['gpt-5', 'gpt-5-nano'] },
  GEMINI: { default: 'gemini-3.8-flash', more: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] },
  NOVA: { default: 'nova-2-lite-v1', more: ['nova-pro-v1'] },
};
const PROVIDERS: AiProvider[] = ['ANTHROPIC', 'OPENAI', 'GEMINI', 'NOVA'];

/**
 * Your JobHunter token, or one lent from the Key pool. Also step 1 of the first-login setup,
 * which has its own "Get your token here" link (`link` false leaves this card's out).
 */
export function JobHunterKeys({
  saved,
  link = true,
  nested = false,
}: {
  saved: ApiKey | null;
  link?: boolean;
  nested?: boolean;
}) {
  const t = useTranslations('Settings.keys');
  return (
    <JobHunterKey
      own={saved}
      ownCard={
        <KeyCard
          kind="JOBHUNTER"
          name={t('jobhunter.name')}
          hint={t('jobhunter.hint')}
          testHint={t('jobhunter.testHint')}
          paste={t('paste')}
          confirmDelete={t('confirmDelete')}
          saved={saved}
          nested={nested}
          {...(link
            ? { link: { href: 'https://jobspipe.dev', label: t('jobhunter.getToken') } }
            : {})}
        />
      }
    />
  );
}

/** The Jobs API's sign-up page: each user gets their own key, 14 days at no cost, no card. */
const THEJOBSAPI_SIGNUP = 'https://thejobsapi.com/sign-up';

/**
 * Your The Jobs API key. It only has jobs in the US, Canada, the UK, Australia and Germany, so
 * searches elsewhere skip it. What is left this month comes from The Jobs API's own answers.
 */
export function TheJobsApiKey({
  saved,
  nested = false,
}: {
  saved: ApiKey | null;
  nested?: boolean;
}) {
  const t = useTranslations('Settings.keys.thejobsapi');
  return (
    <KeyCard
      kind="THEJOBSAPI"
      name={t('name')}
      hint={t('hint')}
      testHint={t('testHint')}
      paste={t('paste')}
      confirmDelete={t('confirmDelete')}
      saved={saved}
      nested={nested}
      link={{ href: THEJOBSAPI_SIGNUP, label: t('getKey') }}
    />
  );
}

/**
 * What is left of a key, in its own words: The Jobs API counts jobs (and requests) left this
 * month, JobsPipe credits.
 */
export function useLeftText() {
  const t = useTranslations('Settings.keys');
  return (key: Pick<ApiKey, 'kind' | 'requestsLeft'>, count: number): string => {
    if (key.kind !== 'THEJOBSAPI') return t('credits', { count });
    const jobs = t('thejobsapi.jobsLeft', { count });
    return typeof key.requestsLeft === 'number'
      ? `${jobs} · ${t('thejobsapi.requestsLeft', { count: key.requestsLeft })}`
      : jobs;
  };
}

/** JSearch's own sign-up page, where each user gets their own key. */
const JSEARCH_SIGNUP = 'https://app.openwebninja.com/api/jsearch';

/**
 * Your JSearch key, with this month's requests and your plan's limit. The app counts each
 * request itself (JSearch doesn't say how many are left) and warns you at 90%.
 */
export function JSearchKey({ saved, nested = false }: { saved: ApiKey | null; nested?: boolean }) {
  const t = useTranslations('Settings.keys');
  return (
    <KeyCard
      kind="JSEARCH"
      name={t('jsearch.name')}
      hint={t('jsearch.hint')}
      testHint={t('jsearch.testHint')}
      paste={t('jsearch.paste')}
      confirmDelete={t('jsearch.confirmDelete')}
      saved={saved}
      nested={nested}
      link={{ href: JSEARCH_SIGNUP, label: t('jsearch.getKey') }}
    >
      {saved && <JSearchUsage saved={saved} />}
    </KeyCard>
  );
}

/** Adzuna's developer page, where each user gets their own App ID and key. */
const ADZUNA_SIGNUP = 'https://developer.adzuna.com/signup';

/** Your Adzuna App ID and key: two boxes, saved together as "appId:key". */
export function AdzunaKey({ saved, nested = false }: { saved: ApiKey | null; nested?: boolean }) {
  const t = useTranslations('Settings.keys.adzuna');
  return (
    <KeyCard
      kind="ADZUNA"
      name={t('name')}
      hint={t('hint')}
      testHint={t('testHint')}
      paste={t('appId')}
      second={t('key')}
      confirmDelete={t('confirmDelete')}
      saved={saved}
      nested={nested}
      link={{ href: ADZUNA_SIGNUP, label: t('getKey') }}
    />
  );
}

/** Hunter's API page, where each user gets their own key (50 credits a month at no cost). */
const HUNTER_SIGNUP = 'https://hunter.io/api';

/** Brave's dashboard, where each user gets their own Search key ($5 credit a month). */
const BRAVE_SIGNUP = 'https://api-dashboard.search.brave.com/app/keys';

/** Your Hunter.io key for the People finder: work emails Hunter found on public pages. */
export function HunterKey({ saved }: { saved: ApiKey | null }) {
  const t = useTranslations('Settings.keys.people.hunter');
  return (
    <KeyCard
      kind="HUNTER"
      name={t('name')}
      hint={t('hint')}
      testHint={t('testHint')}
      paste={t('paste')}
      confirmDelete={t('confirmDelete')}
      saved={saved}
      link={{ href: HUNTER_SIGNUP, label: t('getKey') }}
    />
  );
}

/** Your Brave Search key for the People finder's "Find automatically". */
export function BraveKey({ saved }: { saved: ApiKey | null }) {
  const t = useTranslations('Settings.keys.people.brave');
  return (
    <KeyCard
      kind="BRAVE"
      name={t('name')}
      hint={t('hint')}
      testHint={t('testHint')}
      paste={t('paste')}
      confirmDelete={t('confirmDelete')}
      saved={saved}
      link={{ href: BRAVE_SIGNUP, label: t('getKey') }}
    />
  );
}

/** "Used this month 34 / 200" with a bar, and the box for your plan's monthly limit. */
function JSearchUsage({ saved }: { saved: ApiKey }) {
  const errorText = useErrorText();
  const t = useTranslations('Settings.keys.jsearch');
  const limitId = useId();
  const setLimit = useSetApiKeyLimit();
  const limit = saved.monthlyLimit ?? 200;
  const used = saved.usedThisMonth ?? 0;
  const [value, setValue] = useState(String(limit));
  const share = Math.min(100, Math.round((used / limit) * 100));
  const almost = !saved.limitReached && used >= Math.ceil(limit * 0.9);
  const number = Number(value);
  const valid = /^\d+$/.test(value.trim()) && number >= 1 && number <= 10_000_000;

  return (
    <>
      <span
        data-tip={t('used')}
        className="flex items-center gap-2 text-xs whitespace-nowrap text-slate-600"
      >
        <div
          role="progressbar"
          aria-label={t('used')}
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={used}
          className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-200"
        >
          <span
            className={`block h-full ${saved.limitReached ? 'bg-red-500' : 'bg-brand-400'}`}
            style={{ width: `${share}%` }}
          />
        </div>
        <span>
          <b className="tabular-nums text-slate-900">
            {used} / {limit}
          </b>
          <span className="sr-only"> {t('used')}</span>
        </span>
      </span>
      {saved.limitReached && (
        <p role="alert" className="basis-full rounded-md bg-red-50 p-2 text-xs text-red-800">
          {t('usedUp')}
        </p>
      )}
      {almost && (
        <p className="order-last basis-full rounded-md bg-amber-50 p-2 text-xs text-amber-900">
          {t('almost', { used, limit, left: limit - used })}
        </p>
      )}
      <form
        className="flex items-center gap-1.5 text-xs"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) setLimit.mutate({ kind: 'JSEARCH', limit: number });
        }}
      >
        <label htmlFor={limitId} className="sr-only">
          {t('limit')}
        </label>
        <input
          id={limitId}
          inputMode="numeric"
          value={value}
          aria-invalid={valid ? undefined : true}
          onChange={(event) => {
            setValue(event.target.value);
          }}
          className="w-16 rounded-md border border-slate-300 px-2 py-0.5 text-sm tabular-nums aria-[invalid=true]:border-red-500"
        />
        <InfoTip label={t('limit')} text={t('limitHint')} />
        {String(limit) !== value.trim() && (
          <button type="submit" disabled={!valid || setLimit.isPending} className={button}>
            {t('saveLimit')}
          </button>
        )}
      </form>
      {setLimit.isError && (
        <p role="alert" className="basis-full text-sm text-red-700">
          {t('limitFailed', { error: errorText(setLimit.error) })}
        </p>
      )}
    </>
  );
}

/**
 * Your AI: Claude, OpenAI, Gemini or Amazon Nova, with its key and model. The AI score runs on
 * it (not on Nova yet), and the copy-and-open buttons everywhere open its chat. Resume-Matcher's status sits below, since it
 * is what uses the key (`matcher` false leaves it out, as in the first-login setup).
 */
export function AiKeys({ keys, matcher = true }: { keys: ApiKey[]; matcher?: boolean }) {
  const t = useTranslations('Settings.keys.ai');
  const { data: me } = useMe();
  const pick = useSetAiProvider();
  const provider = me?.aiProvider ?? 'ANTHROPIC';

  return (
    <div className="pt-2">
      {/* Your AI is a switch in the group title; its long text sits in the ⓘ. */}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className={groupTitle}>{t('heading')}</h3>
        <span id="ai-pick" className="sr-only">
          {t('pick')}
        </span>
        <div
          role="radiogroup"
          aria-labelledby="ai-pick"
          className="flex overflow-hidden rounded-md border border-slate-300"
        >
          {PROVIDERS.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={provider === option}
              disabled={pick.isPending}
              onClick={() => {
                if (option !== provider) pick.mutate(option);
              }}
              className="border-l border-slate-300 bg-white px-2 py-1 text-xs whitespace-nowrap text-slate-700 first:border-l-0 sm:px-3 sm:text-sm hover:bg-slate-50 aria-checked:bg-slate-900 aria-checked:font-semibold aria-checked:text-brand-400"
            >
              {t(option)}
            </button>
          ))}
        </div>
        <InfoTip
          label={t('heading')}
          text={`${t('intro')} ${t('chatOpens', { chat: AI_CHATS[provider].name })}`}
        />
      </div>
      <div className="divide-y divide-slate-100">
        {/* key= starts a fresh card for the other provider, with its own form state. */}
        <AiKeyCard
          key={provider}
          provider={provider}
          saved={keys.find((key) => key.kind === provider) ?? null}
        />
        {PROVIDERS.map((backup) => (
          <BackupSwitch key={backup} keys={keys} provider={provider} backup={backup} />
        ))}
        {matcher && <ResumeMatcherStatus />}
      </div>
    </div>
  );
}

/**
 * Backup AI: when your AI hits its daily limit, is busy or refuses the key, the backup is asked
 * once instead. Any AI with a saved key can be it, except your main AI; only one at a time, so
 * turning one on replaces the other.
 */
export function BackupSwitch({
  keys,
  provider,
  backup,
}: {
  keys: ApiKey[];
  provider: AiProvider;
  backup: AiProvider;
}) {
  const t = useTranslations('Settings.keys.ai');
  const { data: me } = useMe();
  const setBackup = useSetAiBackup();
  if (backup === provider || !keys.some((key) => key.kind === backup)) return null;
  const names = { mainAi: AI_CHATS[provider].name, backupAi: AI_CHATS[backup].name };
  return (
    <SwitchRow
      label={t('backup', names)}
      tip={t('backupHint', names)}
      guide="backupAi"
      checked={me?.aiBackup === backup}
      disabled={setBackup.isPending}
      onChange={(on) => {
        setBackup.mutate(on ? backup : null);
      }}
    />
  );
}

/** One AI's key with its model box. */
export function AiKeyCard({ provider, saved }: { provider: AiProvider; saved: ApiKey | null }) {
  const t = useTranslations('Settings.keys.ai');
  return (
    <KeyCard
      kind={provider}
      name={t(`keyName.${provider}`)}
      hint={t(`hint.${provider}`)}
      testHint={t('testHint')}
      paste={t('paste')}
      confirmDelete={t('confirmDelete')}
      saved={saved}
      models={MODELS[provider]}
    />
  );
}

interface CardProps {
  kind: ApiKeyKind;
  name: string;
  hint: string;
  testHint: string;
  paste: string;
  confirmDelete: string;
  saved: ApiKey | null;
  /** For an AI key: the default model and some others, for the model box. */
  models?: { default: string; more: string[] };
  /** Where to get a key, e.g. "Get your token here". */
  link?: { href: string; label: string };
  /** A key in two parts (Adzuna's App ID and key): the second box's placeholder. */
  second?: string;
  /** More for this key under the box, e.g. JSearch's monthly count. */
  children?: ReactNode;
  /**
   * Shown inside another form (Job Market's "Add key"): the box is a group, not a <form>, so it
   * can't submit the outer form; Enter and Save still save the key.
   */
  nested?: boolean;
}

/**
 * The key box: a <form> on its own, or a group inside another form (its inputs then save the
 * key on Enter, instead of sending the outer form).
 */
function KeyForm({
  nested,
  label,
  onSave,
  children,
}: {
  nested: boolean;
  label: string;
  onSave: () => void;
  children: ReactNode;
}) {
  const className = 'flex min-w-0 flex-1 flex-wrap items-center gap-2';
  if (!nested) {
    return (
      <form
        className={className}
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        {children}
      </form>
    );
  }
  return (
    <div role="group" aria-label={label} className={className}>
      {children}
    </div>
  );
}

/** One key: a Saved badge with Test, Replace and Delete when saved, a password box when not. */
export function KeyCard({
  kind,
  name,
  hint,
  testHint,
  paste,
  confirmDelete,
  saved,
  models,
  link,
  second,
  children,
  nested = false,
}: CardProps) {
  const errorText = useErrorText();
  const t = useTranslations('Settings.keys');
  const leftText = useLeftText();
  const tg = useTranslations('Guide');
  const inputId = useId();
  const modelId = useId();
  const save = useSaveApiKey();
  const remove = useDeleteApiKey();
  const test = useTestApiKey();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [secondValue, setSecondValue] = useState('');
  const secondId = useId();
  const full = second ? `${value.trim()}:${secondValue.trim()}` : value;
  const empty = value.trim() === '' || (second !== undefined && secondValue.trim() === '');
  const [model, setModel] = useState(saved?.model ?? '');
  const [confirming, setConfirming] = useState(false);
  const showForm = !saved || editing;
  const submit = () => {
    save.mutate(
      { kind, value: full, model: models ? model.trim() || null : null },
      {
        onSuccess: () => {
          setValue('');
          setSecondValue('');
          setEditing(false);
        },
      },
    );
  };
  // Inside another form, Enter in a box saves the key and never sends that form.
  const enterSaves = nested
    ? (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        if (!save.isPending && !empty) submit();
      }
    : undefined;

  const tips = `${hint}${saved ? ` ${testHint}` : ''}`;
  // Every key says where to get one: its own link, else the sign-up page in KEY_SIGNUP.
  const getKey = link ?? { href: KEY_SIGNUP[kind], label: tg(`get.${kind}`) };
  const form = showForm && (
    <KeyForm nested={nested} label={name} onSave={submit}>
      <label htmlFor={inputId} className="sr-only">
        {second === undefined ? name : paste}
      </label>
      <input
        id={inputId}
        type="password"
        autoComplete="off"
        spellCheck={false}
        placeholder={paste}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
        }}
        onKeyDown={enterSaves}
        className="w-40 min-w-0 flex-1 rounded-md border border-slate-300 px-2.5 py-1 font-mono text-sm"
      />
      {second !== undefined && (
        <>
          <label htmlFor={secondId} className="sr-only">
            {second}
          </label>
          <input
            id={secondId}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={second}
            value={secondValue}
            onChange={(event) => {
              setSecondValue(event.target.value);
            }}
            onKeyDown={enterSaves}
            className="w-40 min-w-0 flex-1 rounded-md border border-slate-300 px-2.5 py-1 font-mono text-sm"
          />
        </>
      )}
      {/* The tick saves. A real submit button, so Enter in the box saves too. */}
      <Tip text={t('save')}>
        <button
          type={nested ? 'button' : 'submit'}
          onClick={nested ? submit : undefined}
          disabled={save.isPending || empty}
          aria-label={save.isPending ? t('saving') : t('save')}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white text-base font-bold text-emerald-700 hover:border-emerald-300 hover:bg-emerald-50 disabled:opacity-50"
        >
          <Icon icon={Check} />
        </button>
      </Tip>
      {editing && (
        <TipButton
          tip={t('cancel')}
          tone="no"
          onClick={() => {
            setEditing(false);
            setValue('');
            setSecondValue('');
            setModel(saved?.model ?? '');
            save.reset();
          }}
        >
          <Icon icon={X} />
        </TipButton>
      )}
      {models && <ModelBox id={modelId} models={models} value={model} onChange={setModel} />}
      {/* No key yet: the way to get one, in words, not only the small ↗ at the end. */}
      {!saved && (
        <a
          href={getKey.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap text-brand-700 underline hover:text-brand-800"
        >
          {getKey.label}
          <Icon icon={ExternalLink} size="xs" />
          <span className="sr-only">{tg('newTab')}</span>
        </a>
      )}
    </KeyForm>
  );

  return (
    <div data-key-row className="@container space-y-2 py-2.5">
      {/* One line: name and ⓘ, status, the box or extra info, then the icon buttons. */}
      <div className={keyLine}>
        <span className={rowName}>
          <h3 className="text-sm font-semibold text-slate-900">{name}</h3>
          <GuideTip id={KEY_GUIDE[kind]} label={t('about', { name })} text={tips} prefer="below" />
          <StatusMark ok={saved !== null} label={saved ? t('saved') : t('notSet')} />
        </span>
        <div className={rowMiddle}>
          {form}
          {models && saved && !editing && (
            <SavedModel kind={kind} saved={saved} models={models} id={modelId} />
          )}
          {saved && saved.credits !== null && (
            <span className="text-xs whitespace-nowrap text-slate-600">
              {leftText(saved, saved.credits)}
            </span>
          )}
          {children}
        </div>
        <div className={rowButtons}>
          {saved && !editing && (
            // A saved key is never shown again, not even its last letters: the badge says it is set.
            <>
              <TipButton
                tip={test.isPending ? t('testing') : t('test')}
                tone="plain"
                disabled={test.isPending}
                onClick={() => {
                  test.mutate(kind, {
                    // The job popup turns its AI parts off (or on again) from this result.
                    onSuccess: (result) => {
                      if (models) noteAiResult(result.ok, result.error);
                    },
                  });
                }}
              >
                <PlayIcon />
              </TipButton>
              <TipButton
                tip={t('replace')}
                tone="plain"
                onClick={() => {
                  setEditing(true);
                  test.reset();
                }}
              >
                <PencilIcon />
              </TipButton>
              <TipButton
                tip={t('deleteLabel', { name })}
                tone="no"
                onClick={() => {
                  setConfirming(true);
                }}
              >
                <BinIcon />
              </TipButton>
            </>
          )}
          {saved && (
            <TipLink tip={getKey.label} href={getKey.href}>
              <OutIcon />
            </TipLink>
          )}
        </div>
      </div>

      {confirming && saved && (
        <div
          role="alertdialog"
          aria-label={t('delete')}
          className="flex flex-wrap items-center gap-2 rounded-md border border-red-200 bg-red-50 p-2.5 text-sm text-red-800"
        >
          <span className="flex-1">{confirmDelete}</span>
          <button
            type="button"
            className="rounded-md bg-red-600 px-3 py-1 text-sm font-medium text-white hover:bg-red-700"
            disabled={remove.isPending}
            onClick={() => {
              remove.mutate(kind, {
                onSuccess: () => {
                  setConfirming(false);
                },
              });
            }}
          >
            {t('delete')}
          </button>
          <TipButton
            tip={t('cancel')}
            tone="plain"
            onClick={() => {
              setConfirming(false);
            }}
          >
            <Icon icon={X} />
          </TipButton>
        </div>
      )}

      {save.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t('saveFailed', { error: errorText(save.error) })}
        </p>
      )}
      {test.data && (
        <p
          role={test.data.ok ? 'status' : 'alert'}
          className={`text-sm ${test.data.ok ? 'text-emerald-700' : 'text-red-700'}`}
        >
          {test.data.ok && <Icon icon={Check} inline />}
          {test.data.ok
            ? test.data.credits === null
              ? t('works')
              : `${t('works')} · ${leftText({ kind, requestsLeft: null }, test.data.credits)}`
            : t('testFailed', { error: test.data.error ?? '' })}
        </p>
      )}
      {test.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t('testFailed', { error: errorText(test.error) })}
        </p>
      )}
    </div>
  );
}

/** The model box: free text, with the default and a few others to pick from. */
function ModelBox({
  id,
  models,
  value,
  onChange,
}: {
  id: string;
  models: { default: string; more: string[] };
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('Settings.keys.ai');
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <label htmlFor={id} className="text-xs text-slate-600">
        {t('model')}
      </label>
      <input
        id={id}
        list={`${id}-list`}
        value={value}
        placeholder={models.default}
        spellCheck={false}
        aria-describedby={`${id}-hint`}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-0.5 font-mono text-xs"
      />
      <datalist id={`${id}-list`}>
        {[models.default, ...models.more].map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
      {/* The placeholder shows the default; the full sentence is for screen readers. */}
      <span id={`${id}-hint`} className="sr-only">
        {t('modelHint', { model: models.default })}
      </span>
    </span>
  );
}

/** Changes the model of a saved key without pasting the key again. */
function SavedModel({
  kind,
  saved,
  models,
  id,
}: {
  kind: ApiKeyKind;
  saved: ApiKey;
  models: { default: string; more: string[] };
  id: string;
}) {
  const errorText = useErrorText();
  const t = useTranslations('Settings.keys.ai');
  const setModel = useSetApiKeyModel();
  const [value, setValue] = useState(saved.model ?? '');
  const changed = value.trim() !== (saved.model ?? '');

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        setModel.mutate({ kind, model: value.trim() || null });
      }}
    >
      <ModelBox
        id={id}
        models={models}
        value={value}
        onChange={(next) => {
          setValue(next);
          setModel.reset();
        }}
      />
      {changed && (
        <button type="submit" disabled={setModel.isPending} className={button}>
          {t('saveModel')}
        </button>
      )}
      {setModel.isSuccess && !changed && (
        <span role="status" className="text-sm text-emerald-700">
          <Icon icon={Check} inline />
          {t('modelSaved')}
        </span>
      )}
      {setModel.isError && (
        <span role="alert" className="text-sm text-red-700">
          {errorText(setModel.error)}
        </span>
      )}
    </form>
  );
}
