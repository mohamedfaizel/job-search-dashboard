import { useJobMatch, useMatchJob } from '@jobsearch/data';
import { ActivityIndicator, Text } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { TipButton } from '../ui/TipButton';
import { Card, TabState, tabStyles as s } from './parts';

const PARTS = [
  ['keywordMatch', 'keywords'],
  ['skillsCoverage', 'skills'],
  ['titleMatch', 'title'],
  ['sectionCompleteness', 'sections'],
  ['dateConsistency', 'dates'],
] as const;

/** Strong, partial or weak, at the same steps as the website. */
export function verdict(score: number): 'strong' | 'partial' | 'weak' {
  if (score >= 75) return 'strong';
  if (score >= 50) return 'partial';
  return 'weak';
}

/**
 * The AI score tab: Resume-Matcher scores your master resume against this ad with your own AI
 * key (a minute or two). Shows the score, its five parts, the missing keywords and tips.
 */
export function AiScoreTab({ jobId }: { jobId: string }) {
  const t = useTranslations('JobTabs');
  const tParts = useTranslations('JobTabs.parts');
  const errorText = useErrorText();
  const match = useJobMatch(jobId);
  const start = useMatchJob();
  if (match.isPending || match.isError) {
    return <TabState error={match.error} loadingLabel={t('loading')} />;
  }
  const data = match.data;
  const running = start.isPending || data?.status === 'PENDING';
  const button = (
    <TipButton
      label={data ? t('scoreAgain') : t('scoreStart')}
      tip={t('scoreTip')}
      tone="dark"
      disabled={running}
      onPress={() => {
        start.mutate(jobId);
      }}
    />
  );
  return (
    <Card title={t('scoreTitle')}>
      <Text style={s.muted}>{t('scoreIntro')}</Text>
      {running && <ActivityIndicator color={colors.black} accessibilityLabel={t('scoreRunning')} />}
      {running && <Text style={s.muted}>{t('scoreRunning')}</Text>}
      {data?.status === 'FAILED' && (
        <Text accessibilityRole="alert" style={s.error}>
          {t('scoreFailed', { error: data.error ?? '' })}
        </Text>
      )}
      {start.isError && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(start.error)}
        </Text>
      )}
      {data?.status === 'READY' && data.score !== null && (
        <>
          {data.outdated && <Text style={s.muted}>{t('scoreOutdated')}</Text>}
          <Text style={s.big}>
            {t('scoreValue', { score: Math.round(data.score) })}{' '}
            <Text style={s.muted}>{t(verdict(data.score))}</Text>
          </Text>
          {PARTS.map(([key, name]) => {
            const value = data[key];
            return (
              <Text key={key} style={s.text}>
                {tParts(name)}: {value === null ? '–' : `${String(Math.round(value))}%`}
              </Text>
            );
          })}
          {data.missingKeywords.length > 0 && (
            <Text style={s.text}>
              {t('scoreMissing', { words: data.missingKeywords.join(', ') })}
            </Text>
          )}
          {data.recommendations.map((tip) => (
            <Text key={tip} style={s.text}>
              • {tip}
            </Text>
          ))}
        </>
      )}
      {!running && button}
    </Card>
  );
}
