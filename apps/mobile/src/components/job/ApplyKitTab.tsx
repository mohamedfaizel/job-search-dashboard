import { useApplyQueue, useChangeApplyQueue, useJobInsights } from '@jobsearch/data';
import { Text } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { TipButton } from '../people/ui';
import { Card, CopyShare, TabState, tabStyles as s } from './parts';

/**
 * The Apply kit tab: the resume, cover letter and form answers written for this job, to copy or
 * share. No kit yet? Put the job in your Apply queue and the kit is written there. The PDFs and
 * the editor stay on the website, where there is room for them.
 */
export function ApplyKitTab({ jobId }: { jobId: string }) {
  const t = useTranslations('JobTabs');
  const errorText = useErrorText();
  const insights = useJobInsights(jobId);
  const queue = useApplyQueue();
  const change = useChangeApplyQueue();
  if (!insights.data) return <TabState error={insights.error} loadingLabel={t('loading')} />;
  const kit = insights.data.jobResume;
  const queued = (queue.data ?? []).some((item) => item.jobId === jobId);
  const parts = kit
    ? ([
        ['resume', kit.text],
        ['coverLetter', kit.coverLetter],
        ['formAnswers', kit.formAnswers],
      ] as const)
    : [];
  return (
    <>
      <Card title={t('kitTitle')}>
        <Text style={s.muted}>{kit ? t('kitReady') : t('kitNone')}</Text>
        <TipButton
          label={queued ? t('queueRemove') : t('queueAdd')}
          tip={queued ? t('queueRemoveTip') : t('queueAddTip')}
          tone={queued ? 'outline' : 'dark'}
          disabled={change.isPending || queue.isPending}
          onPress={() => {
            change.mutate({ jobIds: [jobId], remove: queued });
          }}
        />
        {change.isError && (
          <Text accessibilityRole="alert" style={s.error}>
            {errorText(change.error)}
          </Text>
        )}
        <Text style={s.muted}>{t('kitWeb')}</Text>
      </Card>
      {parts
        .filter(([, text]) => text.trim() !== '')
        .map(([key, text]) => (
          <Card key={key} title={t(`kit.${key}`)}>
            <Text selectable style={s.text} numberOfLines={12}>
              {text}
            </Text>
            <CopyShare text={text} title={t(`kit.${key}`)} />
          </Card>
        ))}
    </>
  );
}
