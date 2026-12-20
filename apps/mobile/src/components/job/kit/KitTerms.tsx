import { useRemoveInsightTerm, useSetHaveTerm } from '@jobsearch/data';
import { Check, X } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../../lib/theme';
import { useErrorText } from '../../../lib/useErrorText';
import { Icon } from '../../Icon';
import { TipButton } from '../../ui/TipButton';
import { tabStyles as s } from '../parts';

/** One skill or keyword the job asks for. `keyword` tells the API which list it is on. */
export interface KitTerm {
  term: string;
  covered: boolean;
  keyword: boolean;
}

/**
 * The job's skills and keywords: the ones your resume has are ticked, a missing one gets ✓ ("I
 * have this": it goes on your profile's Skills) or ✕ (not for this job: left out of the prompt).
 */
export function KitTerms({ jobId, terms }: { jobId: string; terms: KitTerm[] }) {
  const t = useTranslations('Kit');
  const errorText = useErrorText();
  const have = useSetHaveTerm();
  const remove = useRemoveInsightTerm();
  const busy = have.isPending || remove.isPending;
  const error = have.error ?? remove.error;
  return (
    <View style={styles.list}>
      {terms.map((term) => (
        <View key={`${term.keyword ? 'k' : 's'}:${term.term}`} style={s.row}>
          {term.covered && <Icon icon={Check} size="sm" color={colors.green} />}
          <Text
            accessibilityLabel={term.covered ? t('covered', { term: term.term }) : term.term}
            style={[s.text, styles.grow, term.covered ? styles.covered : styles.missing]}
          >
            {term.term}
          </Text>
          {!term.covered && (
            <>
              <TipButton
                label={t('have', { term: term.term })}
                tip={t('haveTip')}
                icon={Check}
                tone="yes"
                disabled={busy}
                onPress={() => {
                  have.mutate({ jobId, term: term.term, have: true, keyword: term.keyword });
                }}
              />
              <TipButton
                label={t('drop', { term: term.term })}
                tip={t('dropTip')}
                icon={X}
                tone="no"
                disabled={busy}
                onPress={() => {
                  remove.mutate({ jobId, term: term.term });
                }}
              />
            </>
          )}
        </View>
      ))}
      {error && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(error)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 4 },
  grow: { flex: 1 },
  covered: { color: colors.green },
  missing: { color: colors.text },
});
