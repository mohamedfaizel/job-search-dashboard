import type { Profile } from '@jobsearch/data';
import { useResumeMatcherStatus, useSyncResumeToMatcher, useUploadResume } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { AutoHide } from '../../../components/AutoHide';
import { useErrorText } from '../../../i18n/useErrorText';
import { AchievementOffer } from './AchievementOffer';

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT =
  '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

interface Props {
  fileName: string | null;
  /** The button text, "Replace" for example. */
  label?: string | undefined;
  /** Hides the line next to the button (the panel shows the file on its own row). */
  bare?: boolean;
  onUploaded?: (profile: Profile) => void;
}

/** Picks a PDF or Word file and sends it straight away; the API turns it into text. */
export function ResumeUpload({ fileName, label, bare = false, onUploaded }: Props) {
  const errorText = useErrorText();
  const t = useTranslations('Profile.resume');
  const upload = useUploadResume();
  const matcher = useResumeMatcherStatus();
  const syncToMatcher = useSyncResumeToMatcher();
  const inputId = useId();
  const [tooBig, setTooBig] = useState(false);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor={inputId}
          className="cursor-pointer rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500"
        >
          {upload.isPending ? t('reading') : (label ?? t('upload'))}
          <input
            id={inputId}
            type="file"
            accept={ACCEPT}
            disabled={upload.isPending}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              // Clear it so picking the same file again still fires onChange.
              e.target.value = '';
              if (!file) return;
              upload.reset();
              // The API refuses bigger files too; checking here saves sending them.
              setTooBig(file.size > MAX_BYTES);
              if (file.size > MAX_BYTES) return;
              upload.mutate(file, {
                onSuccess: (profile) => {
                  onUploaded?.(profile);
                  // Jobs are matched against Resume-Matcher's copy, so send the new file along.
                  if (matcher.data?.reachable) syncToMatcher.mutate();
                },
              });
            }}
          />
        </label>
        {!bare && (
          <span className="text-xs text-slate-600">
            {fileName ? t('lastUpload', { file: fileName }) : t('uploadHint')}
          </span>
        )}
      </div>
      {upload.isSuccess && (
        <AchievementOffer key={`offer-${String(upload.submittedAt)}`} profile={upload.data} />
      )}
      {upload.isSuccess && (
        <AutoHide key={`read-${String(upload.submittedAt)}`}>
          <p role="status" className="text-sm text-emerald-700">
            {t('read')}
          </p>
        </AutoHide>
      )}
      {(tooBig || upload.isError) && (
        <p role="alert" className="text-sm text-red-700">
          {tooBig ? t('tooBig') : errorText(upload.error)}
        </p>
      )}
    </div>
  );
}
