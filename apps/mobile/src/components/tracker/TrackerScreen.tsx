import type { Application, ApplicationStatus } from '@jobsearch/data';
import {
  useFunnel,
  useMarkFollowedUp,
  useMyApplications,
  useUpdateJobStatus,
} from '@jobsearch/data';
import { router } from 'expo-router';
import { BellRing, Check, ChevronDown, ChevronRight, MoveRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { ExportButton } from '../ExportButton';
import { Icon } from '../Icon';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { StatusPicker } from '../StatusPicker';
import { Sheet } from '../ui/Sheet';
import { Tip } from '../ui/Tip';
import { TipButton } from '../ui/TipButton';

/** The board's columns, in the website's order. */
export const TRACKER_COLUMNS: readonly ApplicationStatus[] = [
  'SAVED',
  'APPLIED',
  'INTERVIEWING',
  'OFFER',
  'REJECTED',
  'NO_REPLY',
];

/** Closed columns start folded, so the jobs still moving are on top. */
const FOLDED_AT_START: readonly ApplicationStatus[] = ['REJECTED', 'NO_REPLY'];

/** "Applied 12 · Interviews 3 · Offers 1 · 25% replied": the funnel in one line. */
function FunnelLine() {
  const t = useTranslations('Tracker');
  const funnel = useFunnel().data;
  if (!funnel) return null;
  const parts = [
    t('applied', { count: funnel.applied }),
    t('interviews', { count: funnel.interviews }),
    t('offers', { count: funnel.offers }),
    ...(funnel.responseRate === null
      ? []
      : [t('replied', { percent: Math.round(funnel.responseRate * 100) })]),
  ];
  return <Text style={styles.funnel}>{parts.join(' · ')}</Text>;
}

/** One job on the board: tap to open it; "Move" changes its status; a due follow-up is gold. */
function TrackerCard({ app, onMove }: { app: Application; onMove: (app: Application) => void }) {
  const t = useTranslations('Tracker');
  const format = useFormatter();
  const errorText = useErrorText();
  const followed = useMarkFollowedUp();
  return (
    <View style={styles.card}>
      <Tip text={t('openTip')}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            router.push(`/job/${app.job.id}`);
          }}
          style={({ pressed }) => [styles.grow, pressed && styles.pressed]}
        >
          <Text style={styles.title} numberOfLines={2}>
            {app.job.title}
          </Text>
          <Text style={s.muted} numberOfLines={1}>
            {app.job.company.name} ·{' '}
            {t('moved', {
              date: format.dateTime(new Date(app.updatedAt), { day: 'numeric', month: 'short' }),
            })}
          </Text>
        </Pressable>
      </Tip>
      {app.followUpDue && (
        <View style={styles.followRow}>
          <Icon icon={BellRing} size="sm" color={colors.orange} />
          <Text style={styles.follow}>{t('followUp')}</Text>
          <TipButton
            label={t('followedUp')}
            tip={t('followedUpTip')}
            icon={Check}
            tone="yes"
            disabled={followed.isPending}
            onPress={() => {
              followed.mutate(app.job.id);
            }}
          />
        </View>
      )}
      {followed.isError && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(followed.error)}
        </Text>
      )}
      <TipButton
        label={t('move')}
        tip={t('moveTip')}
        lead={MoveRight}
        onPress={() => {
          onMove(app);
        }}
      />
    </View>
  );
}

/**
 * The website's Tracker board, made for a phone: one folding section per status instead of
 * columns side by side. The funnel sits on top. Pull down to refresh.
 */
export function TrackerScreen() {
  const t = useTranslations('Tracker');
  const tStatus = useTranslations('Status');
  const errorText = useErrorText();
  const apps = useMyApplications();
  const status = useUpdateJobStatus();
  const [folded, setFolded] = useState<ApplicationStatus[]>([...FOLDED_AT_START]);
  const [moving, setMoving] = useState<Application | null>(null);
  const list = apps.data ?? [];
  return (
    <ScrollView
      contentContainerStyle={styles.page}
      refreshControl={
        <RefreshControl
          refreshing={apps.isRefetching}
          onRefresh={() => {
            void apps.refetch();
          }}
        />
      }
    >
      <View style={styles.top}>
        <View style={styles.topText}>
          <FunnelLine />
        </View>
        <ExportButton kind="TRACKER" columns={TRACKER_EXPORT_COLUMNS} />
      </View>
      {!apps.data && <TabState error={apps.error} loadingLabel={t('loading')} />}
      {apps.data && list.length === 0 && (
        <Card title={t('emptyTitle')}>
          <Text style={s.muted}>{t('empty')}</Text>
        </Card>
      )}
      {status.isError && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(status.error)}
        </Text>
      )}
      {list.length > 0 &&
        TRACKER_COLUMNS.map((column) => {
          const jobs = list.filter((app) => app.status === column);
          const open = !folded.includes(column);
          return (
            <View key={column} style={styles.section}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityLabel={t('column', { status: tStatus(column), count: jobs.length })}
                onPress={() => {
                  setFolded(open ? [...folded, column] : folded.filter((c) => c !== column));
                }}
                style={styles.sectionHead}
              >
                <Icon icon={open ? ChevronDown : ChevronRight} size="sm" color={colors.text} />
                <Text style={styles.sectionTitle}>{tStatus(column)}</Text>
                <Text style={styles.count}>{jobs.length}</Text>
              </Pressable>
              {open &&
                jobs.map((app) => <TrackerCard key={app.job.id} app={app} onMove={setMoving} />)}
            </View>
          );
        })}
      <Sheet
        open={moving !== null}
        title={moving ? t('moveTitle', { title: moving.job.title }) : ''}
        onClose={() => {
          setMoving(null);
        }}
      >
        {moving && (
          <StatusPicker
            value={moving.status}
            busy={status.isPending}
            onChange={(next) => {
              status.mutate({ id: moving.job.id, status: next });
              setMoving(null);
            }}
          />
        )}
      </Sheet>
    </ScrollView>
  );
}

/** The Tracker file holds the status, place and posted date next to title and company. */
const TRACKER_EXPORT_COLUMNS = ['status', 'location', 'postedAt'];

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  topText: { flex: 1 },
  page: { padding: 12, gap: 12 },
  funnel: { fontSize: 13, color: colors.muted },
  section: { gap: 8 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  count: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.black,
    backgroundColor: colors.gold,
    borderRadius: 999,
    overflow: 'hidden',
    paddingHorizontal: 7,
  },
  card: { backgroundColor: colors.white, borderRadius: 12, padding: 12, gap: 8 },
  grow: { gap: 2 },
  pressed: { opacity: 0.7 },
  title: { fontSize: 15, fontWeight: '600', color: colors.text },
  followRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  follow: { flex: 1, fontSize: 13, color: colors.orange, fontWeight: '600' },
});
