import type { Profile } from '@jobsearch/data';
import { RESUME_LANGUAGES } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { InfoTip } from '../../../components/InfoTip';
import { useErrorText } from '../../../i18n/useErrorText';
import { useLanguageName } from '../../profile/components/useLanguageName';
import type { ProfileFormValues } from '../../profile/schema';
import { profileToForm, toProfileInput } from '../../profile/schema';
import { FILE_ROW, FileBadge, SECTION } from './fileRow';
import { MyResumeLook } from './MyResumeLook';
import { OtherResumes } from './OtherResumes';
import { SaveBar, useProfileSection, WithProfile } from './profileSection';
import { ResumeSuggestions } from './ResumeSuggestions';
import { ResumeUpload } from './ResumeUpload';

const card = 'space-y-2 border-b border-slate-200 pb-4';
const SELECT = 'min-w-0 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs';
/**
 * The Resume setup panel: 1 your master resume (file, language, suggestions) and 2 your resumes
 * in other languages. The page limit and "keep my headings" sit in the Config menu of the panel's
 * title row. A change saves by itself; explanations sit behind ⓘ.
 */
export function ResumeFiles() {
  return <WithProfile>{(profile) => <FilesForm profile={profile} />}</WithProfile>;
}

function FilesForm({ profile }: { profile: Profile }) {
  const errorText = useErrorText();
  const t = useTranslations('Profile');
  const tFiles = useTranslations('Resume.files');
  const languageName = useLanguageName();
  const { form, update, saved, setSaved, onSubmit } = useProfileSection(profile);
  const [copiedToBank, setCopiedToBank] = useState(false);
  const {
    register,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = form;

  // The Config menu saves the same profile: start again from the newest copy so a later save
  // here does not put its old values back.
  useEffect(() => {
    if (!isDirty && !isSubmitting) reset(profileToForm(profile));
  }, [profile, isDirty, isSubmitting, reset]);

  const a11y = (name: keyof ProfileFormValues) => ({
    id: name,
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  });

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          void onSubmit(e);
        }}
        onChange={(e) => {
          setSaved(false);
          // The language list saves at once; the file upload saves on its own.
          if (e.target instanceof HTMLSelectElement) e.currentTarget.requestSubmit();
        }}
        noValidate
        className="space-y-4"
      >
        <section aria-labelledby="resume-heading" className={card}>
          <div className="flex items-center gap-2">
            <h2 id="resume-heading" className={SECTION}>
              <span aria-hidden>1 · </span>
              {t('resume.heading')}
            </h2>
            <InfoTip
              label={t('moreAbout', { field: t('resume.heading') })}
              text={t('resume.intro')}
            />
          </div>
          <div className={FILE_ROW}>
            <FileBadge name={profile.resumeFileName} />
            <div className="min-w-0 flex-1">
              <p
                className="truncate text-sm font-medium text-slate-900"
                data-tip={profile.resumeFileName ?? undefined}
              >
                {profile.resumeFileName ?? tFiles('noFile')}
              </p>
              <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-600">
                <label htmlFor="resumeLanguage" className="sr-only">
                  {t('resume.language')}
                </label>
                <select
                  {...register('resumeLanguage')}
                  {...a11y('resumeLanguage')}
                  className={SELECT}
                >
                  {Object.keys(RESUME_LANGUAGES).map((code) => (
                    <option key={code} value={code}>
                      {languageName(code)}
                    </option>
                  ))}
                </select>
                <InfoTip
                  label={t('moreAbout', { field: t('resume.language') })}
                  text={t('resume.languageHint')}
                />
              </div>
            </div>
            <ResumeUpload
              bare
              fileName={profile.resumeFileName}
              label={profile.resumeFileName ? tFiles('replace') : undefined}
            />
          </div>
          <p className="text-xs text-slate-600">{tFiles('fileHint')}</p>
          <MyResumeLook />
          <ResumeSuggestions
            suggestions={profile.resumeSuggestions}
            reviewPrompt={profile.resumeReviewPrompt}
            onUseAchievements={(lines) => {
              // The bank has its own tab: the lines are saved there straight away.
              setSaved(false);
              setCopiedToBank(false);
              update.mutate(
                { ...toProfileInput(profileToForm(profile)), achievements: lines },
                {
                  onSuccess: () => {
                    setCopiedToBank(true);
                  },
                },
              );
            }}
          />
          {copiedToBank && (
            <p role="status" className="text-sm text-emerald-700">
              {tFiles('copiedToBank')}
            </p>
          )}
          <SaveBar
            auto
            label={tFiles('save')}
            savedText={tFiles('saved')}
            busy={isSubmitting}
            showSaved={saved && !isDirty}
            submittedAt={update.submittedAt}
            error={update.isError ? tFiles('saveFailed', { error: errorText(update.error) }) : null}
          />
        </section>
      </form>
      <OtherResumes profile={profile} />
    </div>
  );
}
