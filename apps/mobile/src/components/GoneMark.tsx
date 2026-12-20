import type { Job } from '@jobsearch/data';
import { TriangleAlert } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../lib/theme';
import { Icon } from './Icon';
import { Tip } from './ui/Tip';

/** Closed by the job board, or found closed by the still-open check. */
export const isGone = (job: Pick<Job, 'postingStatus'>) =>
  job.postingStatus === 'expired' || job.postingStatus === 'closed';

/**
 * ⚠ right after a job's title when its ad is gone (page not found, says closed, or sends you
 * away), the same mark as the website. Hold it to read why.
 */
export function GoneMark({ job }: { job: Pick<Job, 'postingStatus'> }) {
  const t = useTranslations('Jobs');
  if (!isGone(job)) return null;
  return (
    <Tip text={t('goneTip')}>
      <View accessible accessibilityRole="image" accessibilityLabel={t('gone')} style={styles.mark}>
        <Icon icon={TriangleAlert} size="xs" color={colors.redText} />
      </View>
    </Tip>
  );
}

const styles = StyleSheet.create({
  mark: {
    flexShrink: 0,
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: colors.redBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
