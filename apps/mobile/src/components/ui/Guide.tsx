import type { AppPlace, GuideId } from '@jobsearch/data';
import {
  APP_PLACES,
  getErrorCode,
  guideForError,
  guideOf,
  KEY_SIGNUP,
  LINKS,
} from '@jobsearch/data';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { ArrowRight, ExternalLink, Info } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { Icon } from '../Icon';
import { Sheet } from './Sheet';
import { Tip } from './Tip';

/** Each place in the app, as a phone screen. The web has its own list. */
export const PLACE_SCREEN: Record<AppPlace, Href> = {
  keys: '/settings',
  google: '/google',
  account: '/account',
  personal: '/profile',
  applications: '/profile',
  achievements: '/profile',
  never: '/profile',
  stories: '/profile',
  templates: '/profile',
  resume: '/resume',
  jobMarket: '/',
  savedSearches: '/quick?panel=searches',
  applyQueue: '/',
  welcome: '/welcome',
};

/** The phone's name for each place ("Me › Settings › API keys"), for the guides' steps. */
export function usePlaceNames(): Record<AppPlace, string> {
  const t = useTranslations('GuidePlace');
  return useMemo(
    () =>
      Object.fromEntries(APP_PLACES.map((place) => [place, t(place)])) as Record<AppPlace, string>,
    [t],
  );
}

/** A guide has up to 3 numbered steps: Guide.guides.<id>.s1, s2, s3. */
const STEPS = ['s1', 's2', 's3'] as const;

/** A button to another site, opened in the phone's browser. */
function OutLink({ url, label }: { url: string; label: string }) {
  const t = useTranslations('Guide');
  return (
    <Tip text={t('newTab')}>
      <Pressable
        accessibilityRole="link"
        onPress={() => {
          void Linking.openURL(url);
        }}
        style={[styles.button, styles.get]}
      >
        <Text style={styles.getText}>{label}</Text>
        <Icon icon={ExternalLink} size="xs" />
      </Pressable>
    </Tip>
  );
}

/** The guide's buttons: the screen in the app, the site that gives the key, other sites. */
export function GuideActions({ id, onGo }: { id: GuideId; onGo?: (() => void) | undefined }) {
  const t = useTranslations('Guide');
  const places = usePlaceNames();
  const { place, key, links = [] } = guideOf(id);
  return (
    <View style={styles.actions}>
      {place && (
        <Pressable
          accessibilityRole="link"
          onPress={() => {
            onGo?.();
            router.push(PLACE_SCREEN[place]);
          }}
          style={[styles.button, styles.go]}
        >
          <Text style={styles.goText}>{t('go', { place: places[place] })}</Text>
          <Icon icon={ArrowRight} size="xs" color={colors.black} />
        </Pressable>
      )}
      {key && <OutLink url={KEY_SIGNUP[key]} label={t(`get.${key}`)} />}
      {links.map((link) => (
        <OutLink key={link} url={LINKS[link]} label={t(`link.${link}`)} />
      ))}
    </View>
  );
}

/** A guide's text, numbered steps and buttons: in the sheet and in the All guides list. */
export function GuideBody({ id, onGo }: { id: GuideId; onGo?: (() => void) | undefined }) {
  const t = useTranslations(`Guide.guides.${id}`);
  const places = usePlaceNames();
  const steps = STEPS.filter((step) => t.has(step)).map((step) => t(step, places));
  return (
    <View style={styles.body}>
      <Text style={styles.text}>{t('text', places)}</Text>
      {steps.map((step, index) => (
        <Text key={step} style={styles.text}>
          {index + 1}. {step}
        </Text>
      ))}
      <GuideActions id={id} onGo={onGo} />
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
  const t = useTranslations(`Guide.guides.${id}`);
  return (
    <Sheet open={open} title={t('title')} onClose={onClose}>
      <GuideBody id={id} onGo={onClose} />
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
