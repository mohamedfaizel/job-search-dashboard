import type { AiProvider, ApiKey, ApiKeyKind } from '@jobsearch/data';
import {
  useDeleteApiKey,
  useMe,
  useMyApiKeys,
  usePeopleEnabled,
  useSaveApiKey,
  useSetAiProvider,
  useSetApiKeyLimit,
  useSetApiKeyModel,
  useTestApiKey,
} from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import type { KeyboardEvent, ReactNode } from 'react';
import { useId, useState } from 'react';
import { InfoTip } from '../../../components/InfoTip';
import { useErrorText } from '../../../i18n/useErrorText';
import { AI_CHATS } from '../../../lib/ai-chat';
import { noteAiResult } from '../../../lib/ai-status';
import { JobHunterKey } from './PoolKeyRequest';
import { ResumeMatcherStatus } from './ResumeMatcherStatus';

const card = 'space-y-4 rounded-lg border border-slate-200 bg-white p-5';
const button =
  'rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60';

/** The model used when the box is empty (the server has the same defaults), and a few others. */
const MODELS: Record<AiProvider, { default: string; more: string[] }> = {
  ANTHROPIC: { default: 'claude-sonnet-5-5', more: ['claude-haiku-5-5', 'claude-opus-5-5'] },
  OPENAI: { default: 'gpt-5-mini', more: ['gpt-5', 'gpt-5-nano'] },
  GEMINI: { default: 'gemini-3.8-flash', more: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] },
};
const PROVIDERS: AiProvider[] = ['ANTHROPIC', 'OPENAI', 'GEMINI'];

/** Settings > API keys: your own keys, so you spend your own credits. */
export function ApiKeys() {
  const errorText = useErrorText();
  const t = useTranslations('Settings.keys');
  const keys = useMyApiKeys();

  return (
    <section aria-labelledby="keys-heading" className={card}>
      <div>
        <h2 id="keys-heading" className="text-lg font-semibold text-slate-900">
          {t('heading')}
        </h2>
        <p className="text-sm text-slate-600">{t('intro')}</p>
      </div>
      {keys.isPending ? (
        <p className="text-sm text-slate-600">{t('loading')}</p>
      ) : keys.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t('loadFailed', { error: errorText(keys.error) })}
        </p>
      ) : (
        <>
          <JobHunterKeys saved={keys.data.find((key) => key.kind === 'JOBHUNTER') ?? null} />
          <JSearchKey saved={keys.data.find((key) => key.kind === 'JSEARCH') ?? null} />
          <AdzunaKey saved={keys.data.find((key) => key.kind === 'ADZUNA') ?? null} />
          <AiKeys keys={keys.data} />
          <PeopleFinder
            saved={keys.data.find((key) => key.kind === 'HUNTER') ?? null}
            brave={keys.data.find((key) => key.kind === 'BRAVE') ?? null}
          />
        </>
      )}
    </section>
  );
}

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

/**
 * People finder: the free sources always run; Hunter.io and Brave only with your own keys.
 * Shown only when People is switched on for you.
 */
export function PeopleFinder({
  saved,
  brave = null,
}: {
  saved: ApiKey | null;
  brave?: ApiKey | null;
}) {
  const t = useTranslations('Settings.keys.people');
  const enabled = usePeopleEnabled();
  if (enabled.data !== true) return null;
  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-semibold text-slate-900">{t('heading')}</h3>
        <p className="text-sm text-slate-600">{t('intro')}</p>
      </div>
      <p className="flex items-center gap-2 text-sm text-slate-700">
        <span aria-hidden className="text-emerald-700">
          ✓
        </span>
        {t('free')}
      </p>
      <KeyCard
        kind="HUNTER"
        name={t('hunter.name')}
        hint={t('hunter.hint')}
        testHint={t('hunter.testHint')}
        paste={t('hunter.paste')}
        confirmDelete={t('hunter.confirmDelete')}
        saved={saved}
        link={{ href: HUNTER_SIGNUP, label: t('hunter.getKey') }}
      />
      <KeyCard
        kind="BRAVE"
        name={t('brave.name')}
        hint={t('brave.hint')}
        testHint={t('brave.testHint')}
        paste={t('brave.paste')}
        confirmDelete={t('brave.confirmDelete')}
        saved={brave}
        link={{ href: BRAVE_SIGNUP, label: t('brave.getKey') }}
      />
    </div>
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
    <div className="space-y-2">
      <div>
        <div className="flex justify-between text-xs text-slate-600">
          <span>{t('used')}</span>
          <span className="font-semibold tabular-nums text-slate-900">
            {used} / {limit}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={t('used')}
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={used}
          className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200"
        >
          <span
            className={`block h-full ${saved.limitReached ? 'bg-red-500' : 'bg-brand-400'}`}
            style={{ width: `${share}%` }}
          />
        </div>
      </div>
      {saved.limitReached && (
        <p role="alert" className="rounded-md bg-red-50 p-2 text-xs text-red-800">
          {t('usedUp')}
        </p>
      )}
      {almost && (
        <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">
          {t('almost', { used, limit, left: limit - used })}
        </p>
      )}
      <form
        className="flex flex-wrap items-center gap-2 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) setLimit.mutate({ kind: 'JSEARCH', limit: number });
        }}
      >
        <label htmlFor={limitId} className="text-slate-700">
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
          className="w-28 rounded-md border border-slate-300 px-2 py-1 text-sm tabular-nums aria-[invalid=true]:border-red-500"
        />
        <InfoTip label={t('limit')} text={t('limitHint')} />
        {String(limit) !== value.trim() && (
          <button type="submit" disabled={!valid || setLimit.isPending} className={button}>
            {t('saveLimit')}
          </button>
        )}
      </form>
      {setLimit.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t('limitFailed', { error: errorText(setLimit.error) })}
        </p>
      )}
    </div>
  );
}

/**
 * Your AI: Claude, OpenAI or Gemini (free key), with its key and model. The AI score runs on it, and the
 * copy-and-open buttons everywhere open its chat. Resume-Matcher's status sits below, since it
 * is what uses the key (`matcher` false leaves it out, as in the first-login setup).
 */
export function AiKeys({ keys, matcher = true }: { keys: ApiKey[]; matcher?: boolean }) {
  const t = useTranslations('Settings.keys.ai');
  const { data: me } = useMe();
  const pick = useSetAiProvider();
  const provider = me?.aiProvider ?? 'ANTHROPIC';

  return (
    <div className="space-y-3 rounded-md border border-slate-200 p-4">
      <div>
        <h3 className="font-semibold text-slate-900">{t('heading')}</h3>
        <p className="text-sm text-slate-600">{t('intro')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span id="ai-pick" className="text-sm font-medium text-slate-800">
          {t('pick')}
        </span>
        <div role="radiogroup" aria-labelledby="ai-pick" className="flex flex-wrap gap-1">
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
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 aria-checked:border-slate-900 aria-checked:bg-slate-900 aria-checked:text-white"
            >
              {t(option)}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-600">
          {t('chatOpens', { chat: AI_CHATS[provider].name })}
        </span>
      </div>
      {/* key= starts a fresh card for the other provider, with its own form state. */}
      <KeyCard
        key={provider}
        kind={provider}
        name={t(`keyName.${provider}`)}
        hint={t(`hint.${provider}`)}
        testHint={t('testHint')}
        paste={t('paste')}
        confirmDelete={t('confirmDelete')}
        saved={keys.find((key) => key.kind === provider) ?? null}
        models={MODELS[provider]}
      />
      {matcher && <ResumeMatcherStatus />}
    </div>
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
  const className = 'flex flex-wrap items-center gap-2';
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

  return (
    <div className="space-y-3 rounded-md border border-slate-200 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-slate-900">{name}</h3>
        {saved ? (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
            {saved.credits === null
              ? `✓ ${t('saved')}`
              : `✓ ${t('saved')} · ${t('credits', { count: saved.credits })}`}
          </span>
        ) : (
          <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
            {t('notSet')}
          </span>
        )}
        {saved && !editing && (
          // A saved key is never shown again, not even its last letters: the badge says it is set.
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={button}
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
              {test.isPending ? t('testing') : t('test')}
            </button>
            <button
              type="button"
              className={button}
              onClick={() => {
                setEditing(true);
                test.reset();
              }}
            >
              {t('replace')}
            </button>
            <button
              type="button"
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-red-700 hover:bg-red-50"
              aria-label={t('deleteLabel', { name })}
              onClick={() => {
                setConfirming(true);
              }}
            >
              {t('delete')}
            </button>
          </div>
        )}
      </div>

      {confirming && saved && (
        <div
          role="alertdialog"
          aria-label={t('delete')}
          className="flex flex-wrap items-center gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          <span className="flex-1">{confirmDelete}</span>
          <button
            type="button"
            className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700"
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
          <button
            type="button"
            className={button}
            onClick={() => {
              setConfirming(false);
            }}
          >
            {t('cancel')}
          </button>
        </div>
      )}

      {showForm && (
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
            className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm"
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
                className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm"
              />
            </>
          )}
          <button
            type={nested ? 'button' : 'submit'}
            onClick={nested ? submit : undefined}
            disabled={save.isPending || empty}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {save.isPending ? t('saving') : t('save')}
          </button>
          {editing && (
            <button
              type="button"
              className={button}
              onClick={() => {
                setEditing(false);
                setValue('');
                setSecondValue('');
                setModel(saved?.model ?? '');
                save.reset();
              }}
            >
              {t('cancel')}
            </button>
          )}
          {models && <ModelBox id={modelId} models={models} value={model} onChange={setModel} />}
        </KeyForm>
      )}
      {models && saved && !editing && (
        <SavedModel kind={kind} saved={saved} models={models} id={modelId} />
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
          {test.data.ok
            ? test.data.credits === null
              ? `✓ ${t('works')}`
              : `✓ ${t('works')} · ${t('credits', { count: test.data.credits })}`
            : t('testFailed', { error: test.data.error ?? '' })}
        </p>
      )}
      {test.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t('testFailed', { error: errorText(test.error) })}
        </p>
      )}
      {children}
      <p className="text-xs text-slate-600">
        {hint} {saved && testHint}
        {link && (
          <>
            {' '}
            <a
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-slate-900 underline"
            >
              {link.label}
            </a>
          </>
        )}
      </p>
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
    <span className="flex w-full flex-wrap items-center gap-2">
      <label htmlFor={id} className="text-sm text-slate-700">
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
        className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm sm:max-w-xs"
      />
      <datalist id={`${id}-list`}>
        {[models.default, ...models.more].map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
      <span id={`${id}-hint`} className="text-xs text-slate-600">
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
          ✓ {t('modelSaved')}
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
