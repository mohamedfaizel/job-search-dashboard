import type { SearchTip } from '@jobsearch/data';
import { useAnswerSearchTip, useSearchTips } from '@jobsearch/data';
import { Check, X } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { Card, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { TipButton } from '../ui/TipButton';

/**
 * Search tuner on the Find tab, the same tips as the website: changes learnt from the jobs you
 * hid (no AI). ✓ adds the rule everywhere, ✕ means don't ask again. Hidden while there are none.
 */
export function SearchTipsCard() {
  const t = useTranslations('Find.tips');
  const errorText = useErrorText();
  const tips = useSearchTips();
  const answer = useAnswerSearchTip();
  if (!tips.data?.length) return null;
  const question = (tip: SearchTip) =>
    tip.kind === 'FLUENT_GERMAN' ? t('german') : t('title', { word: tip.value });
  return (
    <Card title={t('heading')}>
      {tips.data.map((tip) => (
        <View key={`${tip.kind}:${tip.value}`} style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.text}>{question(tip)}</Text>
            <Text style={s.muted}>{t('why', { hidden: tip.hidden, total: tip.total })}</Text>
          </View>
          <TipButton
            label={t('yesLabel')}
            tip={tip.kind === 'FLUENT_GERMAN' ? t('yesGerman') : t('yes', { word: tip.value })}
            icon={Check}
            tone="yes"
            disabled={answer.isPending}
            onPress={() => {
              answer.mutate({ kind: tip.kind, value: tip.value, accept: true });
            }}
          />
          <TipButton
            label={t('noLabel')}
            tip={t('no')}
            icon={X}
            tone="no"
            disabled={answer.isPending}
            onPress={() => {
              answer.mutate({ kind: tip.kind, value: tip.value, accept: false });
            }}
          />
        </View>
      ))}
      <ErrorLine text={answer.error && errorText(answer.error)} />
    </Card>
  );
}
