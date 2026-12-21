import type { DraftId, Job } from '@jobsearch/data';
import {
  CONNECT_LIMIT,
  draftsFrom,
  useJobInsights,
  useMe,
  useMessageTemplates,
  useMyProfile,
} from '@jobsearch/data';
import { useState } from 'react';
import { Text, TextInput } from 'react-native';
import { useTranslations } from 'use-intl';
import { Card, CopyShare, TabState, tabStyles as s } from './parts';

const DRAFTS: DraftId[] = ['connect', 'recruiter', 'thanks'];

/**
 * Messages on the People tab: a LinkedIn note, a message to the recruiter and a thank-you, from
 * your own templates or the app's wording, filled from your profile and this job without AI
 * (German when the job needs German). Same texts as the website.
 */
export function MessagesTab({ job }: { job: Job }) {
  const t = useTranslations('JobTabs');
  const me = useMe().data;
  const profile = useMyProfile();
  const insights = useJobInsights(job.id);
  // Your own templates (saved on the website, My profile › Message templates) come first.
  const templates = useMessageTemplates();
  const [recipient, setRecipient] = useState('');
  if (profile.isPending || insights.isPending) {
    return <TabState error={profile.error ?? insights.error} loadingLabel={t('loading')} />;
  }
  const p = profile.data;
  const language = insights.data?.resumeLanguage === 'de' ? 'de' : 'en';
  const fullName = [p?.firstName, p?.lastName].filter(Boolean).join(' ') || (me?.name ?? '');
  const drafts = draftsFrom(
    {
      language,
      firstName: p?.firstName || fullName.split(' ')[0] || '',
      fullName,
      headline: p?.headline ?? '',
      yearsExperience: p?.yearsExperience ?? null,
      skills: (insights.data?.skills ?? [])
        .filter((x) => x.inResume || x.youHave)
        .map((x) => x.term),
      achievement:
        (p?.achievements ?? '')
          .split('\n')
          .map((line) => line.replace(/^[-•*]\s*/, '').trim())
          .find(Boolean) ?? '',
      title: job.title,
      company: job.company.name,
      recipient,
    },
    templates.data ?? [],
  );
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
