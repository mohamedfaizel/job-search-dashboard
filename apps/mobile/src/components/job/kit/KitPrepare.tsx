import type { JobInsights } from '@jobsearch/data';
import { useApplyQueue, useChangeApplyQueue, useWriteApplyQueueKits } from '@jobsearch/data';
import { ExternalLink, WandSparkles } from 'lucide-react-native';
import { Linking, Text } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../../lib/useErrorText';
import { WRITE_ALL } from '../../today/ApplyQueueCard';
import { TipButton } from '../../ui/TipButton';
import { Card, CopyShare, tabStyles as s } from '../parts';
import { KitTerms } from './KitTerms';

/** Where "Open Claude" goes: a new chat, to paste the prompt into. */
export const CLAUDE_CHAT = 'https://claude.ai/new';

/**
 * Step 1: the keywords to tick, then the prompt for your AI chat (free) or "Write with my key".
 * Writing with your key goes through the Apply queue, the same way as the website's.
 */
export function KitPrepare({ insights }: { insights: JobInsights }) {
  const t = useTranslations('Kit');
  const errorText = useErrorText();
  const queue = useApplyQueue();
  const change = useChangeApplyQueue();
  const write = useWriteApplyQueueKits();
  const jobId = insights.jobId;
  const queued = (queue.data ?? []).some((item) => item.jobId === jobId);
  const terms = [
    ...insights.skills.map((c) => ({
      term: c.term,
      covered: c.inResume || c.youHave,
      keyword: false,
    })),
    ...insights.keywords.map((c) => ({
      term: c.term,
      covered: c.inResume || c.youHave,
      keyword: true,
    })),
  ];
  const writeWithKey = async () => {
    if (!queued) await change.mutateAsync({ jobIds: [jobId], remove: false });
    write.mutate({ ...WRITE_ALL });
  };
  const error = change.error ?? write.error;
  return (
    <>
      <Card title={t('termsTitle')}>
        <Text style={s.muted}>
          {insights.score === null ? t('noResume') : t('score', { score: insights.score })}
        </Text>
        {terms.length > 0 ? (
          <KitTerms jobId={jobId} terms={terms} />
        ) : (
          <Text style={s.muted}>{t('noTerms')}</Text>
        )}
      </Card>
      <Card title={t('writeTitle')}>
        <Text style={s.muted}>{t('writeIntro')}</Text>
        <CopyShare text={insights.prompt} title={t('writeTitle')} />
        <TipButton
          label={t('openClaude')}
          tip={t('openClaudeTip')}
          lead={ExternalLink}
          onPress={() => {
            void Linking.openURL(CLAUDE_CHAT);
          }}
        />
        <Text style={s.label}>{t('orKey')}</Text>
        <TipButton
          label={write.isPending || change.isPending ? t('writing') : t('writeKey')}
          tip={t('writeKeyTip')}
          lead={WandSparkles}
          tone="dark"
          disabled={write.isPending || change.isPending}
          onPress={() => {
            void writeWithKey().catch(() => undefined);
          }}
        />
        {write.isSuccess && <Text style={s.text}>{t('writeStarted')}</Text>}
        {error && (
          <Text accessibilityRole="alert" style={s.error}>
            {errorText(error)}
          </Text>
        )}
        <TipButton
          label={queued ? t('queueRemove') : t('queueAdd')}
          tip={queued ? t('queueRemoveTip') : t('queueAddTip')}
          disabled={change.isPending || queue.isPending}
          onPress={() => {
            change.mutate({ jobIds: [jobId], remove: queued });
          }}
        />
      </Card>
    </>
  );
}
