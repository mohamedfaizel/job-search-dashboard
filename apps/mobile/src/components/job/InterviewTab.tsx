import { useJobInsights, useSaveInterviewPrep } from '@jobsearch/data';
import { useState } from 'react';
import { Text, TextInput } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { TipButton } from '../ui/TipButton';
import { Card, CopyShare, TabState, tabStyles as s } from './parts';

/**
 * The Interview tab: when it is, your saved prep, and the prep prompt to paste into your AI
 * chat. Paste the chat's answer back here to keep it with the job, as on the website.
 */
export function InterviewTab({ jobId }: { jobId: string }) {
  const t = useTranslations('JobTabs');
  const format = useFormatter();
  const errorText = useErrorText();
  const insights = useJobInsights(jobId);
  const save = useSaveInterviewPrep();
  const [reply, setReply] = useState('');
  if (!insights.data) return <TabState error={insights.error} loadingLabel={t('loading')} />;
  const { interviewAt, interviewPrep, interviewPrompt } = insights.data;
  return (
    <>
      <Card title={t('interviewTitle')}>
        <Text style={s.text}>
          {interviewAt
            ? t('interviewAt', {
                date: format.dateTime(new Date(interviewAt), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              })
            : t('interviewNoDate')}
        </Text>
      </Card>
      {interviewPrep && (
        <Card title={t('prepTitle')}>
          <Text selectable style={s.text} numberOfLines={20}>
            {interviewPrep.text}
          </Text>
          <CopyShare text={interviewPrep.text} title={t('prepTitle')} />
        </Card>
      )}
      <Card title={t('promptTitle')}>
        <Text style={s.muted}>{t('promptHint')}</Text>
        <CopyShare text={interviewPrompt} title={t('promptTitle')} />
        <TextInput
          accessibilityLabel={t('replyLabel')}
          placeholder={t('replyLabel')}
          multiline
          value={reply}
          onChangeText={setReply}
          style={[s.input, { minHeight: 96, textAlignVertical: 'top', paddingTop: 10 }]}
        />
        <TipButton
          label={t('replySave')}
          tip={t('replySaveTip')}
          tone="dark"
          disabled={save.isPending || reply.trim() === ''}
          onPress={() => {
            save.mutate(
              { jobId, text: reply.trim() },
              {
                onSuccess: () => {
                  setReply('');
                },
              },
            );
          }}
        />
        {save.isError && (
          <Text accessibilityRole="alert" style={s.error}>
            {errorText(save.error)}
          </Text>
        )}
      </Card>
    </>
  );
}
