'use client';

import { useMyProfile } from '@jobsearch/data';
import { Check, FileText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';

import { useLanguageName } from '../../profile/components/useLanguageName';

/**
 * Your setup at a glance, on the right of the toolbar: the file your resume comes from, its
 * language and the page limit every resume shares. The Setup tab changes them.
 */
export function SetupSummary() {
  const t = useTranslations('Resume.setup');
  const tProfile = useTranslations('Profile.resume');
  const languageName = useLanguageName();
  const { data: profile } = useMyProfile();
  if (!profile) return null;
  return (
    <>
      <Tip text={t('file')}>
        <span>
          <Icon icon={FileText} size="xs" inline />
          {profile.resumeFileName ?? t('noFile')}
        </span>
      </Tip>
      <span>{languageName(profile.resumeLanguage)}</span>
      <span>
        {t('allResumes', { pages: tProfile('pages', { count: profile.resumeMaxPages }) })}
      </span>
      {profile.keepMySections && (
        <span>
          {t('keepHeadings')} <Icon icon={Check} size="xs" inline />
        </span>
      )}
    </>
  );
}
