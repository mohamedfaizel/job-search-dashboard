import type { AppPlace, GuideId } from '@jobsearch/data';
import { getErrorCode, GUIDES, guideForError, KEY_SIGNUP } from '@jobsearch/data';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { ArrowRight, ExternalLink, Info } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { Icon } from '../Icon';
import { Sheet } from './Sheet';

/** Each place in the app, as a phone screen. The web has its own list. */
export const PLACE_SCREEN: Record<AppPlace, Href> = {
  keys: '/settings',
  google: '/google',
  account: '/account',
  personal: '/profile',
  applications: '/profile',
  achievements: '/profile',
  never: '/profile',
  resume: '/resume',
  jobMarket: '/find',
};

/** A guide has up to 3 numbered steps: Guide.<id>.s1, s2, s3. */
const STEPS = ['s1', 's2', 's3'] as const;

/** The guide's two buttons: the screen in the app, and the site that gives the key. */
export function GuideActions({ id, onGo }: { id: GuideId; onGo?: () => void }) {
  const t = useTranslations('Guide');
  const guide = GUIDES[id];
  const key = 'key' in guide ? guide.key : undefined;
  return (
    <View style={styles.actions}>
      <Pressable
        accessibilityRole="link"
        onPress={() => {
          onGo?.();
          router.push(PLACE_SCREEN[guide.place]);
        }}
        style={[styles.button, styles.go]}
      >
        <Text style={styles.goText}>{t(`go.${guide.place}`)}</Text>
        <Icon icon={ArrowRight} size="xs" color={colors.black} />
      </Pressable>
      {key && (
        <Pressable
          accessibilityRole="link"
          accessibilityHint={t('newTab')}
          onPress={() => {
            void Linking.openURL(KEY_SIGNUP[key]);
          }}
          style={[styles.button, styles.get]}
        >
          <Text style={styles.getText}>{t(`get.${key}`)}</Text>
          <Icon icon={ExternalLink} size="xs" />
        </Pressable>
      )}
    </View>
  );
}

/**
 * A guide: for every hint that sends you somewhere. The ⓘ (or a long press on a button that
 * owns a guide) opens a sheet from the bottom with the steps and the buttons, like the web's
 * guide tooltip.
 */
export function GuideSheet({
  id,
  open,
  onClose,
}: {
  id: GuideId;
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations(`Guide.${id}`);
  const steps = STEPS.filter((step) => t.has(step)).map((step) => t(step));
  return (
    <Sheet open={open} title={t('title')} onClose={onClose}>
      <View style={styles.body}>
        <Text style={styles.text}>{t('text')}</Text>
        {steps.map((step, index) => (
          <Text key={step} style={styles.text}>
            {index + 1}. {step}
          </Text>
        ))}
        <GuideActions id={id} onGo={onClose} />
      </View>
    </Sheet>
  );
}

/** The gold ⓘ that opens a guide. */
export function GuideButton({ id, label }: { id: GuideId; label?: string }) {
  const t = useTranslations('Guide');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ?? t('more')}
        hitSlop={10}
        onPress={() => {
          setOpen(true);
        }}
      >
        <Icon icon={Info} color={colors.orange} />
      </Pressable>
      <GuideSheet
        id={id}
        open={open}
        onClose={() => {
          setOpen(false);
        }}
      />
    </>
  );
}

/**
 * An error, and when its fix is somewhere else in the app (a missing key, Gmail sending off),
 * the buttons that go there.
 */
export function ErrorGuide({ error, text }: { error: unknown; text: string }) {
  const guide = guideForError(getErrorCode(error)?.code);
  return (
    <View style={styles.body}>
      <Text accessibilityRole="alert" style={styles.error}>
        {text}
      </Text>
      {guide && <GuideActions id={guide} />}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 6, paddingVertical: 4 },
  text: { fontSize: 14, color: colors.text, lineHeight: 20 },
  error: { fontSize: 13, color: colors.redText },
  actions: { gap: 8, marginTop: 6 },
  button: {
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  go: { backgroundColor: colors.gold },
  goText: { fontSize: 14, fontWeight: '700', color: colors.black },
  get: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  getText: { fontSize: 14, fontWeight: '600', color: colors.text },
});
