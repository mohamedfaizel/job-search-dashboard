import type { AppNotification } from '@jobsearch/data';
import { useMarkNotificationsRead, useNotifications, useUndoNoReply } from '@jobsearch/data';
import { router } from 'expo-router';
import { ChevronRight, Info } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslations } from 'use-intl';
import { useHeadline } from '../lib/alerts';
import { colors } from '../lib/theme';
import { useErrorText } from '../lib/useErrorText';
import { Icon } from './Icon';
import { FitPill } from './JobRow';
import { TipButton } from './ui/TipButton';

/** Kinds whose jobs show no Fit %: they are about your tracker, not new matches. */
const NO_FIT = new Set([
  'INTERVIEW_SOON',
  'NO_REPLY_AUTO',
  'FOLLOW_UP_DRAFTS',
  'OFFER_NOTES',
  'QUEUE_CLOSED',
]);

/** Gmail's Drafts folder of one address, the same link as the website's bell. */
export const draftsLink = (email: string) =>
  `https://mail.google.com/mail/u/${encodeURIComponent(email)}/#drafts`;

/** Undo for jobs that moved to No reply by themselves, or "Undone" once pressed. */
function UndoNoReply({ item }: { item: AppNotification }) {
  const t = useTranslations('Alerts');
  const errorText = useErrorText();
  const undo = useUndoNoReply();
  if (item.undone || undo.isSuccess) return <Text style={styles.hint}>{t('undone')}</Text>;
  return (
    <View style={styles.actions}>
      <TipButton
        label={t('undo')}
        tip={t('noReplyUndoTip')}
        disabled={undo.isPending}
        onPress={() => {
          undo.mutate(item.id);
        }}
      />
      {undo.error && <Text style={styles.error}>{errorText(undo.error)}</Text>}
    </View>
  );
}

/**
 * Your notifications, newest first: new jobs from scheduled searches, interview reminders and
 * answers to your messages (tap one to open the message window).
 * Opening the list marks them read; the ones that were new keep a red dot until you leave.
 */
export function AlertList() {
  const t = useTranslations('Alerts');
  const errorText = useErrorText();
  const list = useNotifications();
  const { mutate: markRead } = useMarkNotificationsRead();
  const [wasUnread, setWasUnread] = useState<ReadonlySet<number> | null>(null);
  const items = list.data?.items;
  if (items && !wasUnread) {
    setWasUnread(new Set(items.filter((item) => item.readAt === null).map((item) => item.id)));
  }

  useEffect(() => {
    if (wasUnread && wasUnread.size > 0) markRead();
  }, [wasUnread, markRead]);

  if (list.isPending) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.black} accessibilityLabel={t('loading')} />
      </View>
    );
  }
  if (list.isError) {
    return (
      <Text accessibilityRole="alert" style={styles.error}>
        {errorText(list.error)}
      </Text>
    );
  }
  return (
    <FlatList
      data={items}
      keyExtractor={(item) => String(item.id)}
      renderItem={({ item }) => <Alert item={item} unread={wasUnread?.has(item.id) ?? false} />}
      ListEmptyComponent={<Text style={styles.empty}>{t('empty')}</Text>}
    />
  );
}

function Alert({ item, unread }: { item: AppNotification; unread: boolean }) {
  const t = useTranslations('Alerts');
  const headline = useHeadline();
  const more = item.count - item.jobs.length;
  if (item.kind === 'MESSAGE_REPLY') {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          router.push('/messages');
        }}
        style={({ pressed }) => [
          styles.card,
          styles.opens,
          unread && styles.unread,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.headLine}>
          {unread && <View accessibilityLabel={t('unread')} style={styles.dot} />}
          <Text style={styles.headline}>{headline(item)}</Text>
          <Icon icon={ChevronRight} size="sm" color={colors.orange} />
        </View>
        <Text style={styles.hint}>{t('messageHint')}</Text>
      </Pressable>
    );
  }
  // A note with nothing to open gets an ⓘ, so it doesn't look like a button.
  const infoOnly =
    item.jobs.length === 0 && !(item.kind === 'FOLLOW_UP_DRAFTS' && item.searchName !== '');
  return (
    <View style={[styles.card, unread && styles.unread]}>
      <View style={styles.headLine}>
        {unread && <View accessibilityLabel={t('unread')} style={styles.dot} />}
        {infoOnly && (
          <View accessible accessibilityLabel={t('infoOnly')}>
            <Icon icon={Info} size="sm" color={colors.orange} />
          </View>
        )}
        <Text style={styles.headline}>{headline(item)}</Text>
      </View>
      {item.jobs.map((job) => (
        <Pressable
          key={job.id}
          accessibilityRole="button"
          onPress={() => {
            router.push(`/job/${job.id}`);
          }}
          style={({ pressed }) => [styles.job, pressed && styles.pressed]}
        >
          <View style={styles.jobText}>
            <Text style={styles.jobTitle} numberOfLines={1}>
              {job.title}
            </Text>
            <Text style={styles.company} numberOfLines={1}>
              {job.company}
            </Text>
          </View>
          {!NO_FIT.has(item.kind) && <FitPill score={job.fit} />}
          <Icon icon={ChevronRight} size="sm" color={colors.orange} />
        </Pressable>
      ))}
      {item.kind === 'INTERVIEW_SOON' && <Text style={styles.hint}>{t('interviewHint')}</Text>}
      {item.kind === 'QUEUE_CLOSED' && <Text style={styles.hint}>{t('queueClosedHint')}</Text>}
      {item.kind === 'NO_REPLY_AUTO' && (
        <>
          <Text style={styles.hint}>{t('noReplyHint')}</Text>
          <UndoNoReply item={item} />
        </>
      )}
      {item.kind === 'FOLLOW_UP_DRAFTS' && (
        <>
          <Text style={styles.hint}>{t('followUpDraftsHint')}</Text>
          {item.searchName !== '' && (
            <View style={styles.actions}>
              <TipButton
                label={t('openDrafts')}
                tip={t('openDraftsTip')}
                tone="dark"
                onPress={() => {
                  void Linking.openURL(draftsLink(item.searchName));
                }}
              />
            </View>
          )}
        </>
      )}
      {item.kind === 'OFFER_NOTES' && <Text style={styles.hint}>{t('offerNotesHint')}</Text>}
      {item.kind === 'WEEKLY_REPORT' && (item.weekly?.tips ?? 0) > 0 && (
        <Text style={styles.hint}>{t('weeklyTips', { count: item.weekly?.tips ?? 0 })}</Text>
      )}
      {item.kind !== 'INTERVIEW_SOON' && more > 0 && (
        <Text style={styles.hint}>{t('more', { count: more })}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center' },
  error: { margin: 16, color: colors.redText },
  empty: { margin: 16, color: colors.muted, textAlign: 'center' },
  card: {
    gap: 6,
    backgroundColor: colors.white,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  unread: { backgroundColor: colors.orangeBg },
  // Notes you can open: a gold edge, like the website's bell.
  opens: { borderLeftWidth: 4, borderLeftColor: colors.gold },
  headLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.red },
  headline: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: colors.text },
  job: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderLeftWidth: 3,
    borderLeftColor: colors.gold,
  },
  pressed: { backgroundColor: colors.line },
  jobText: { flex: 1 },
  jobTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  company: { fontSize: 13, color: colors.muted },
  hint: { fontSize: 13, color: colors.muted },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
});
