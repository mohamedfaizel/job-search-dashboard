import type { Profile } from '@jobsearch/data';
import { achievementIdeas, useSaveAchievements } from '@jobsearch/data';
import { Check, Trophy, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { Icon } from '../Icon';
import { TipButton } from '../ui/TipButton';

/**
 * "Save these to your achievements?" The resume lines with numbers (found without AI), all ticked
 * at first; untick what isn't a real achievement and save. Shown after a resume upload, and from
 * the set-up list on the Me tab.
 */
export function AchievementOffer({
  profile,
  onClose,
  explainEmpty = false,
}: {
  profile: Profile;
  onClose?: () => void;
  /** Say so when the resume has no new lines (the Me tab); after an upload, show nothing. */
  explainEmpty?: boolean;
}) {
  const t = useTranslations('Setup.offer');
  const errorText = useErrorText();
  const save = useSaveAchievements();
  const [ideas] = useState(() => achievementIdeas(profile.resumeText, profile.achievements));
  const [ticked, setTicked] = useState(() => new Set(ideas));
  const [closed, setClosed] = useState(false);

  if (closed) return null;
  if (!ideas.length) return explainEmpty ? <Text style={styles.muted}>{t('none')}</Text> : null;
  if (save.isSuccess) {
    return (
      <Text accessibilityLiveRegion="polite" style={styles.saved}>
        {t('saved', { count: save.variables.lines.length })}
      </Text>
    );
  }
  const chosen = ideas.filter((idea) => ticked.has(idea));
  const toggle = (idea: string) => {
    setTicked((now) => {
      const next = new Set(now);
      if (next.has(idea)) next.delete(idea);
      else next.add(idea);
      return next;
    });
  };

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Icon icon={Trophy} size="sm" color={colors.orange} />
        <Text accessibilityRole="header" style={styles.title}>
          {t('title')}
        </Text>
      </View>
      <Text style={styles.muted}>{t('hint')}</Text>
      {ideas.map((idea) => {
        const on = ticked.has(idea);
        return (
          <Pressable
            key={idea}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={idea}
            onPress={() => {
              toggle(idea);
            }}
            style={styles.row}
          >
            <View style={[styles.box, on && styles.boxOn]}>
              {on && <Icon icon={Check} size="xs" color={colors.gold} />}
            </View>
            <Text style={styles.text}>{idea}</Text>
          </Pressable>
        );
      })}
      <View style={styles.buttons}>
        <TipButton
          label={t('save', { count: chosen.length })}
          tip={t('saveTip')}
          tone="dark"
          lead={Check}
          disabled={!chosen.length || save.isPending}
          onPress={() => {
            save.mutate({ profile, lines: chosen });
          }}
        />
        <TipButton
          label={t('notNow')}
          tip={t('notNowTip')}
          lead={X}
          onPress={() => {
            setClosed(true);
            onClose?.();
          }}
        />
      </View>
      {save.isError && (
        <Text accessibilityRole="alert" style={styles.error}>
          {errorText(save.error)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.orangeBg,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  muted: { fontSize: 13, lineHeight: 18, color: colors.muted },
  saved: { fontSize: 14, color: colors.green },
  error: { fontSize: 13, color: colors.redText },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44 },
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
  text: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text },
  buttons: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
