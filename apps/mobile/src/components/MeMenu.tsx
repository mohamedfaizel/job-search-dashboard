import { useLogOut, useMe } from '@jobsearch/data';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import {
  BookOpen,
  ChevronRight,
  CircleHelp,
  FileText,
  IdCard,
  LogOut,
  Settings,
  ShieldCheck,
  UserRound,
} from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { forgetThisPhone } from '../lib/push';
import { colors } from '../lib/theme';
import { Icon } from './Icon';
import { Dedication } from './me/Dedication';
import { VideoGuideList } from './me/VideoGuideList';
import { SetupCard } from './setup/SetupCard';
import { Tip } from './ui/Tip';

/** One row of the Me list: an icon, a name, a short line about it, and an arrow. */
function MenuRow({
  icon,
  title,
  hint,
  onPress,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  onPress: () => void;
}) {
  return (
    <Tip text={hint}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        onPress={onPress}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <Icon icon={icon} size="md" color={colors.text} />
        <View style={styles.grow}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.hint}>{hint}</Text>
        </View>
        <Icon icon={ChevronRight} size="sm" color={colors.muted} />
      </Pressable>
    </Tip>
  );
}

/**
 * The Me tab: who you are, then one row per place: Profile, Resume, Settings, Account, Admin
 * (admins only), All guides, help, and Log out. At the bottom: the maker's Bismillah and dedication.
 */
export function MeMenu() {
  const t = useTranslations('Me');
  const tg = useTranslations('Guide');
  const me = useMe();
  const logOut = useLogOut();
  const go = (href: Href) => () => {
    router.push(href);
  };
  return (
    <ScrollView contentContainerStyle={styles.page}>
      {me.data && (
        <View style={styles.card}>
          <Text style={styles.name}>{me.data.name}</Text>
          <Text style={styles.hint}>{me.data.email}</Text>
        </View>
      )}
      <SetupCard />
      <View style={styles.card}>
        <MenuRow
          icon={IdCard}
          title={t('profile')}
          hint={t('profileHint')}
          onPress={go('/profile')}
        />
        <MenuRow
          icon={FileText}
          title={t('resume')}
          hint={t('resumeHint')}
          onPress={go('/resume')}
        />
        <MenuRow
          icon={Settings}
          title={t('settings')}
          hint={t('settingsHint')}
          onPress={go('/settings')}
        />
        <MenuRow
          icon={UserRound}
          title={t('account')}
          hint={t('accountHint')}
          onPress={go('/account')}
        />
        {me.data?.role === 'ADMIN' && (
          <MenuRow
            icon={ShieldCheck}
            title={t('admin')}
            hint={t('adminHint')}
            onPress={go('/admin')}
          />
        )}
        <MenuRow
          icon={BookOpen}
          title={tg('all.open')}
          hint={tg('all.openTip')}
          onPress={go('/guides')}
        />
        <MenuRow
          icon={CircleHelp}
          title={t('help')}
          hint={t('helpHint')}
          onPress={go('/messages')}
        />
        <MenuRow
          icon={LogOut}
          title={t('logOut')}
          hint={t('logOutHint')}
          onPress={() => {
            // While still logged in: the server only lets you remove your own phone.
            void forgetThisPhone().finally(() => {
              logOut.mutate(undefined, {
                onSuccess: () => {
                  router.replace('/login');
                },
              });
            });
          }}
        />
      </View>
      <Text style={styles.note}>{t('webNote')}</Text>
      <Dedication />
      <VideoGuideList />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 12, gap: 12 },
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  pressed: { opacity: 0.6 },
  grow: { flex: 1 },
  name: { fontSize: 17, fontWeight: '700', color: colors.text, paddingTop: 10 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  hint: { fontSize: 13, color: colors.muted, paddingBottom: 2 },
  note: { fontSize: 13, color: colors.muted, paddingHorizontal: 4 },
});
