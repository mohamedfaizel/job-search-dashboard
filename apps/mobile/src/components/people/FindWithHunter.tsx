import { useFindWithHunter, useHunterSearchUsage, useMyApiKeys } from '@jobsearch/data';
import { Mail } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { ErrorGuide, GuideButton } from '../ui/Guide';
import { peopleStyles as s, TipButton } from '../ui/TipButton';

/**
 * "Find with Hunter", like the website: asks Hunter.io now with your own key. The full search
 * asks Hunter only once, so this is how you try again after adding the key. Without a key it
 * opens the guide with the steps and links.
 */
export function FindWithHunter({ jobId }: { jobId: string }) {
  const t = useTranslations('People.yourself');
  const tp = useTranslations('People');
  const errorText = useErrorText();
  const hasKey = useMyApiKeys().data?.some((key) => key.kind === 'HUNTER') === true;
  const usage = useHunterSearchUsage(hasKey);
  const find = useFindWithHunter(jobId);

  if (!hasKey) {
    return (
      <View style={[s.row, { flexWrap: 'nowrap' }]}>
        <Text style={[s.small, s.grow]}>{t('hunterNoKey')}</Text>
        <GuideButton id="hunterKey" label={t('hunterAddKey')} />
      </View>
    );
  }
  const line = find.data?.search?.pages.find((page) => page.source === 'HUNTER');
  return (
    <View style={{ gap: 4 }}>
      <View style={s.row}>
        <TipButton
          label={find.isPending ? t('hunterSearching') : t('hunter')}
          tip={t('hunterTip')}
          tone="dark"
          lead={Mail}
          disabled={find.isPending}
          onPress={() => {
            find.mutate();
          }}
        />
        {usage.data && (
          <Text style={s.small}>
            {t('hunterToday', {
              used: usage.data.limit - usage.data.left,
              limit: usage.data.limit,
            })}
          </Text>
        )}
      </View>
      {find.isError && <ErrorGuide error={find.error} text={errorText(find.error)} />}
      {line && (
        <Text accessibilityRole="text" style={s.small}>
          {line.skipped
            ? t('hunterSkipped', {
                why: tp.has(`skipped.${line.skipped}`)
                  ? tp(`skipped.${line.skipped}`)
                  : line.skipped,
              })
            : t('hunterFound', { count: line.found })}
        </Text>
      )}
    </View>
  );
}
