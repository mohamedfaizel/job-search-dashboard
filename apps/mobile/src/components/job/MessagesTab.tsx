import type { DraftId, Job } from '@jobsearch/data';
import {
  CONNECT_LIMIT,
  recruiterDrafts,
  useJobInsights,
  useMe,
  useMyProfile,
} from '@jobsearch/data';
import { useState } from 'react';
import { Text, TextInput } from 'react-native';
import { useTranslations } from 'use-intl';
import { Card, CopyShare, TabState, tabStyles as s } from './parts';

const DRAFTS: DraftId[] = ['connect', 'recruiter', 'thanks'];

/**
 * The Messages tab: a LinkedIn note, a message to the recruiter and a thank-you, made from your
 * profile and this job without AI (German when the job needs German). Same texts as the website.
 */
export function MessagesTab({ job }: { job: Job }) {
  const t = useTranslations('JobTabs');
  const me = useMe().data;
  const profile = useMyProfile();
  const insights = useJobInsights(job.id);
  const [recipient, setRecipient] = useState('');
  if (profile.isPending || insights.isPending) {
    return <TabState error={profile.error ?? insights.error} loadingLabel={t('loading')} />;
  }
  const p = profile.data;
  const language = insights.data?.resumeLanguage === 'de' ? 'de' : 'en';
  const fullName = [p?.firstName, p?.lastName].filter(Boolean).join(' ') || (me?.name ?? '');
  const drafts = recruiterDrafts({
    language,
    firstName: p?.firstName || fullName.split(' ')[0] || '',
    fullName,
    headline: p?.headline ?? '',
    yearsExperience: p?.yearsExperience ?? null,
    skills: (insights.data?.skills ?? []).filter((x) => x.inResume || x.youHave).map((x) => x.term),
    achievement:
      (p?.achievements ?? '')
        .split('\n')
        .map((line) => line.replace(/^[-•*]\s*/, '').trim())
        .find(Boolean) ?? '',
    title: job.title,
    company: job.company.name,
    recipient,
  });
  return (
    <>
      <Card title={t('messagesTitle')}>
        <Text style={s.label}>{t('recipientLabel')}</Text>
        <TextInput
          accessibilityLabel={t('recipientLabel')}
          placeholder={t('recipientPlaceholder')}
          value={recipient}
          onChangeText={setRecipient}
          style={s.input}
        />
        <Text style={s.muted}>{t(language === 'de' ? 'inGerman' : 'inEnglish')}</Text>
      </Card>
      {DRAFTS.map((id) => (
        <Card key={id} title={t(`drafts.${id}`)}>
          <Text style={s.muted}>{t(`when.${id}`)}</Text>
          {id === 'connect' && (
            <Text style={drafts.connect.length > CONNECT_LIMIT ? s.error : s.muted}>
              {t('chars', { count: drafts.connect.length, limit: CONNECT_LIMIT })}
            </Text>
          )}
          <Text selectable style={s.text}>
            {drafts[id]}
          </Text>
          <CopyShare text={drafts[id]} title={t(`drafts.${id}`)} />
        </Card>
      ))}
    </>
  );
}
