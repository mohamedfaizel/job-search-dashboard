import { useMyProfile, useUpdateProfile } from '@jobsearch/data';
import { ChevronDown, Settings2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useId, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { useDismiss } from '../../../lib/use-dismiss';
import { profileToForm, toProfileInput } from '../../profile/schema';

const PAGES = [1, 2, 3] as const;

/**
 * "⚙ Config ▾" in the Resume setup panel's title row: the two settings shared by all your
 * resumes (page limit, keep my headings). A change saves at once.
 */
export function ResumeConfig() {
  const t = useTranslations('Resume.config');
  const tProfile = useTranslations('Profile');
  const errorText = useErrorText();
  const profile = useMyProfile();
  const update = useUpdateProfile();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(open, box, close);
  const data = profile.data;

  // Sends the latest saved profile with one setting changed, so nothing else is overwritten.
  const save = (change: { resumeMaxPages?: number; keepMySections?: boolean }) => {
    if (!data) return;
    update.mutate({ ...toProfileInput(profileToForm(data)), ...change });
  };

  return (
    <div ref={box} className="relative">
      <Tip text={t('hint')}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={menuId}
          disabled={!data}
          onClick={() => {
            setOpen((value) => !value);
          }}
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
        >
          <Icon icon={Settings2} size="xs" />
          {t('button')}
          <Icon icon={ChevronDown} size="xs" />
        </button>
      </Tip>
      {open && data && (
        <div
          id={menuId}
          className="absolute right-0 z-50 mt-1 w-64 space-y-3 rounded-lg border border-t-4 border-slate-200 border-t-brand-400 bg-white p-3 shadow-lg"
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span id={`${menuId}-pages`} className="text-sm font-medium text-slate-800">
                {t('maxPages')}
              </span>
              <InfoTip
                label={tProfile('moreAbout', { field: t('maxPages') })}
                text={tProfile('resume.maxPagesHint')}
              />
            </div>
            <div
              role="group"
              aria-labelledby={`${menuId}-pages`}
              className="inline-flex overflow-hidden rounded-md border border-slate-300"
            >
              {PAGES.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={data.resumeMaxPages === n}
                  disabled={update.isPending}
                  onClick={() => {
                    save({ resumeMaxPages: n });
                  }}
                  className={`px-3 py-1 text-sm ${
                    data.resumeMaxPages === n
                      ? 'bg-black font-semibold text-brand-400'
                      : 'bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              role="switch"
              aria-checked={data.keepMySections}
              disabled={update.isPending}
              onClick={() => {
                save({ keepMySections: !data.keepMySections });
              }}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-800"
            >
              <span
                aria-hidden
                className={`relative h-5 w-9 rounded-full transition-colors ${
                  data.keepMySections ? 'bg-brand-500' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
                    data.keepMySections ? 'left-[1.125rem]' : 'left-0.5'
                  }`}
                />
              </span>
              {t('keepHeadings')}
            </button>
            <InfoTip
              label={tProfile('moreAbout', { field: t('keepHeadings') })}
              text={tProfile('resume.keepSectionsHint')}
            />
          </div>
          {update.isPending && <p className="text-xs text-slate-600">{tProfile('saving')}</p>}
          {update.isError && (
            <p role="alert" className="text-xs text-red-700">
              {errorText(update.error)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
