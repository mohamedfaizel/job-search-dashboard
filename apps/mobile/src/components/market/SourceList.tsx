import type { ImportSource } from '@jobsearch/data';
import { KEY_SOURCES, NO_KEY_SOURCES, useSourceStatus } from '@jobsearch/data';
import { router } from 'expo-router';
import { Check, KeyRound } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { Icon } from '../Icon';
import { tabStyles as s } from '../job/parts';
import { Tip } from '../ui/Tip';
import { TipButton } from '../ui/TipButton';

/**
 * "Where to look": one tick box per job board, those that need no key first. A board that needs
 * a key you don't have yet is greyed out, with "Add key" to Settings, like the website.
 */
export function SourceList({
  value,
  onChange,
}: {
  value: ImportSource[];
  onChange: (sources: ImportSource[]) => void;
}) {
  const t = useTranslations('Market');
  const names = useTranslations('Find.sources');
  const { status } = useSourceStatus();
  return (
    <View style={styles.list}>
      {[...NO_KEY_SOURCES, ...KEY_SOURCES].map((source) => {
        const state = status(source);
        const off = state === 'off';
        const on = value.includes(source) && !off;
        return (
          <View key={source} style={styles.row}>
            <Tip text={t(`sourceHints.${state}`)}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled: off }}
                disabled={off}
                onPress={() => {
                  onChange(on ? value.filter((v) => v !== source) : [...value, source]);
                }}
                style={[styles.tick, styles.grow, off && styles.off]}
              >
                <View style={[styles.box, on && styles.boxOn]}>
                  {on && <Icon icon={Check} size="xs" color={colors.gold} />}
                </View>
                <View style={styles.grow}>
                  <Text style={s.text}>{names(source)}</Text>
                  <Text style={s.muted}>{t(`sourceHints.${state}`)}</Text>
                </View>
              </Pressable>
            </Tip>
            {off && (
              <TipButton
                label={t('addKey')}
                tip={t('addKeyTip')}
                lead={KeyRound}
                onPress={() => {
                  router.push('/settings');
                }}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tick: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  grow: { flex: 1 },
  off: { opacity: 0.5 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.black },
});
