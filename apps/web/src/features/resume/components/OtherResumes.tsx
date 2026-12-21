import type { LanguageResume, Profile } from '@jobsearch/data';
import {
  RESUME_LANGUAGES,
  useDeleteLanguageResume,
  useSaveLanguageResume,
  useTranslationPrompt,
  useUploadLanguageResume,
} from '@jobsearch/data';
import { Check, X } from 'lucide-react';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { AutoHide } from '../../../components/AutoHide';
import { Icon, OpensElsewhere } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { useAiChat } from '../../../lib/ai-chat';
import { inputClass } from '../../profile/components/Field';
import { useLanguageName } from '../../profile/components/useLanguageName';
import { FILE_ROW, FileBadge, SECTION } from './fileRow';

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = '.pdf,.docx';
const BUTTON =
  'rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const PRIMARY =
  'rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50';

const SELECT = 'rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm';

/** "Upload a PDF or Word file" for one language. */
function UploadButton({
  language,
  label,
  onDone,
}: {
  language: string;
  label?: string;
  onDone?: () => void;
}) {
  const errorText = useErrorText();
  const t = useTranslations('Profile.other');
  const nameOf = useLanguageName();
  const upload = useUploadLanguageResume();
  const id = useId();
  const [tooBig, setTooBig] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <label
        htmlFor={id}
        className={`${BUTTON} cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500`}
      >
        {upload.isPending ? t('reading') : (label ?? t('upload'))}
        <input
          id={id}
          type="file"
          accept={ACCEPT}
          aria-label={t('uploadLabel', { language: nameOf(language) })}
          disabled={upload.isPending}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setTooBig(file.size > MAX_BYTES);
            if (file.size > MAX_BYTES) return;
            upload.mutate({ language, file }, { onSuccess: () => onDone?.() });
          }}
        />
      </label>
      {(tooBig || upload.isError) && (
        <span role="alert" className="text-sm text-red-700">
          {tooBig ? t('tooBig') : errorText(upload.error)}
        </span>
      )}
    </span>
  );
}

/** Called after a resume is saved, so the page can say so even though the form starts again. */
type OnSaved = (language: string) => void;

/**
 * One saved resume in another language: open it in the Resume builder (the one place you edit
 * resume text), replace it with a file, or delete it.
 */
function SavedResume({
  resume,
  justSaved,
  onSaved,
}: {
  resume: LanguageResume;
  justSaved: boolean;
  onSaved: OnSaved;
}) {
  const errorText = useErrorText();
  const t = useTranslations('Profile.other');
  const format = useFormatter();
  const remove = useDeleteLanguageResume();
  const name = useLanguageName()(resume.language);

  return (
    <div className="space-y-1.5">
      <div className={FILE_ROW}>
        <FileBadge name={resume.fileName} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900">
            {resume.fileName ?? t('pasted')}
          </p>
          <p className="text-xs text-slate-600">
            {name} ·{' '}
            {t('savedOn', {
              date: format.dateTime(new Date(resume.updatedAt), { dateStyle: 'medium' }),
            })}
          </p>
        </div>
        <Link
          href={`/resume?language=${encodeURIComponent(resume.language)}`}
          aria-label={t('edit', { language: name })}
          className="text-xs font-medium text-brand-800 underline hover:text-black"
        >
          {t('editShort')}
        </Link>
        <UploadButton
          language={resume.language}
          label={t('replaceShort')}
          onDone={() => {
            onSaved(resume.language);
          }}
        />
        <Tip text={t('deleteLanguage', { language: name })}>
          <button
            type="button"
            aria-label={t('deleteLanguage', { language: name })}
            className="rounded p-1 text-red-700 hover:bg-red-50 disabled:opacity-50"
            disabled={remove.isPending}
            onClick={() => {
              remove.mutate(resume.language);
            }}
          >
            <Icon icon={X} size="sm" />
          </button>
        </Tip>
      </div>
      {justSaved && (
        <AutoHide key={resume.updatedAt}>
          <p role="status" className="text-sm text-emerald-700">
            <Icon icon={Check} inline />
            {resume.fileName
              ? t('savedNoteFile', { language: name, file: resume.fileName })
              : t('savedNote', { language: name })}
          </p>
        </AutoHide>
      )}
      {remove.error && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(remove.error)}
        </p>
      )}
    </div>
  );
}

/**
 * Adds your resume in one more language: translate the master resume with Claude (one prompt,
 * facts and language levels kept), then paste the answer or upload a file you already have.
 */
function AddResume({ languages, onSaved }: { languages: string[]; onSaved: OnSaved }) {
  const errorText = useErrorText();
  const [language, setLanguage] = useState(languages.includes('de') ? 'de' : (languages[0] ?? ''));
  const [text, setText] = useState('');
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const t = useTranslations('Profile.other');
  const chat = useAiChat();
  const nameOf = useLanguageName();
  const prompt = useTranslationPrompt(language);
  const save = useSaveLanguageResume();
  const selectId = useId();
  const boxId = useId();
  const name = nameOf(language);

  const copyPrompt = async () => {
    setCopied(null);
    const { data } = await prompt.refetch();
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
    window.open(chat.url, '_blank', 'noopener');
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={selectId} className="sr-only">
          {t('addIn')}
        </label>
        <select
          id={selectId}
          value={language}
          onChange={(e) => {
            setLanguage(e.target.value);
            setCopied(null);
          }}
          className={SELECT}
        >
          {languages.map((code) => (
            <option key={code} value={code}>
              {nameOf(code)}
            </option>
          ))}
        </select>
        <UploadButton
          language={language}
          label={t('uploadShort')}
          onDone={() => {
            onSaved(language);
          }}
        />
      </div>
      <details>
        <summary className="cursor-pointer text-xs font-medium text-brand-800">
          {t('translateInstead')}
        </summary>
        <ol className="list-decimal space-y-3 pl-5 text-sm text-slate-700">
          <li className="space-y-2">
            <p>{t('noResume', { language: name })}</p>
            <button
              type="button"
              className={BUTTON}
              disabled={prompt.isFetching}
              onClick={() => {
                void copyPrompt();
              }}
            >
              {prompt.isFetching ? t('gettingPrompt') : t('copyPrompt')}
              <OpensElsewhere />
            </button>
            {copied && (
              <p role="status" className="text-slate-600">
                {copied === 'yes' ? t('copied') : t('copyFailed')}
              </p>
            )}
            {prompt.isError && (
              <p role="alert" className="text-red-700">
                {errorText(prompt.error)}
              </p>
            )}
            {prompt.data && (
              <details open={copied === 'failed'}>
                <summary className="cursor-pointer text-xs text-slate-600">
                  {t('showPrompt')}
                </summary>
                <textarea
                  readOnly
                  value={prompt.data}
                  aria-label={t('promptLabel')}
                  rows={6}
                  className={`${inputClass} mt-1 font-mono text-xs`}
                />
              </details>
            )}
          </li>
          <li className="space-y-2">
            <label htmlFor={boxId} className="block">
              {t('paste', { language: name })}
            </label>
            <textarea
              id={boxId}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
              }}
              rows={8}
              className={`${inputClass} font-mono`}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={PRIMARY}
                disabled={save.isPending || !text.trim()}
                onClick={() => {
                  save.mutate(
                    { language, text },
                    {
                      onSuccess: () => {
                        setText('');
                        setCopied(null);
                        onSaved(language);
                      },
                    },
                  );
                }}
              >
                {save.isPending ? t('saving') : t('saveResume', { language: name })}
              </button>
            </div>
            {save.isError && (
              <p role="alert" className="text-red-700">
                {errorText(save.error)}
              </p>
            )}
          </li>
        </ol>
      </details>
    </div>
  );
}

/**
 * Your master resume in other languages. A job whose ad is in one of them is checked against
 * that resume (so German keywords are found in a German resume), and its apply kit starts from
 * it. With no resume in the ad's language, the master resume is used.
 */
export function OtherResumes({ profile }: { profile: Profile }) {
  const t = useTranslations('Profile.other');
  const tProfile = useTranslations('Profile');
  // The language saved last, to confirm it: the saved resume's form starts again after a save.
  const [justSaved, setJustSaved] = useState<string | null>(null);
  const taken = new Set([profile.resumeLanguage, ...profile.otherResumes.map((r) => r.language)]);
  const free = Object.keys(RESUME_LANGUAGES).filter((code) => !taken.has(code));

  return (
    <section aria-labelledby="other-resumes-heading" className="space-y-2">
      <div className="flex items-center gap-2">
        <h2 id="other-resumes-heading" className={SECTION}>
          <span aria-hidden>2 · </span>
          {t('heading')}{' '}
          <span className="font-normal tracking-normal text-slate-600 normal-case">
            ({t('optional')})
          </span>
        </h2>
        <InfoTip light label={tProfile('moreAbout', { field: t('heading') })} text={t('intro')} />
      </div>
      {profile.otherResumes.map((resume) => (
        // key includes the save time, so the row starts again from a newly saved version.
        <SavedResume
          key={`${resume.language}-${resume.updatedAt}`}
          resume={resume}
          justSaved={justSaved === resume.language}
          onSaved={setJustSaved}
        />
      ))}
      {free.length > 0 && <AddResume key={free.join()} languages={free} onSaved={setJustSaved} />}
    </section>
  );
}
