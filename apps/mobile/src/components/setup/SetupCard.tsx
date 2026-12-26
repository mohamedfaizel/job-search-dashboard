import type { SetupStep, SetupStepId } from '@jobsearch/data';
import {
  ACHIEVEMENTS_NEEDED,
  autopilotOn,
  STEP_GUIDE,
  useMyProfile,
  useSavedSearches,
  useSetAutopilot,
  useSetupProgress,
} from '@jobsearch/data';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import {
  BookOpen,
  Bot,
  Check,
  Database,
  FileUser,
  Link2,
  MessageSquareText,
  Palette,
  Rocket,
  Trophy,
  UserRound,
  UsersRound,
} from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { Icon } from '../Icon';
import { GuideButton } from '../ui/Guide';
import { Sheet } from '../ui/Sheet';
import { TipButton } from '../ui/TipButton';
import { AchievementOffer } from './AchievementOffer';

/** Where each step's "Do it" goes on the phone. Achievements opens the offer sheet instead. */
export const STEP_ROUTES: Record<Exclude<SetupStepId, 'achievements'>, Href> = {
  resume: '/resume',
  design: '/resume',
  personal: '/profile',
  ai: '/settings',
  sources: '/',
  autopilot: '/quick?panel=searches',
  people: '/settings',
  // Story bank and message templates are edited on My profile (on the website for now).
  stories: '/profile',
  templates: '/profile',
  // Its own screen: Settings only links to it, so "Do it" would stop one step short.
  google: '/google',
};

const STEP_ICONS: Record<SetupStepId, LucideIcon> = {
  resume: FileUser,
  design: Palette,
  achievements: Trophy,
  personal: UserRound,
  ai: Bot,
  sources: Database,
  autopilot: Rocket,
  people: UsersRound,
  stories: BookOpen,
  templates: MessageSquareText,
  google: Link2,
};

/** The gold ring with the percent in the middle. */
export function SetupRing({ percent, size = 56 }: { percent: number; size?: number }) {
  const stroke = 6;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.line} strokeWidth={stroke} />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={colors.gold}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${String((length * percent) / 100)} ${String(length)}`}
          transform={`rotate(-90 ${String(size / 2)} ${String(size / 2)})`}
        />
      </Svg>
      <View style={styles.ringText}>
        <Text style={styles.percent}>{percent}%</Text>
      </View>
    </View>
  );
}

/**
 * Autopilot's "Do it": a button per saved search switches Autopilot on right here; with no saved
 * search, Job Market opens to make one.
 */
function AutopilotDoIt() {
  const t = useTranslations('Setup');
  const searches = useSavedSearches().data ?? [];
  const setAutopilot = useSetAutopilot();
  if (!searches.length) {
    return (
      <TipButton
        label={t('doIt')}
        tip={t('hints.autopilot')}
        tone="gold"
        lead={Rocket}
        onPress={() => {
          router.push(STEP_ROUTES.autopilot);
        }}
      />
    );
  }
  return (
    <>
      {searches.slice(0, 3).map((search) => (
        <TipButton
          key={search.id}
          label={search.name}
          tip={t('autopilotOnTip', { name: search.name })}
          tone="gold"
          lead={Rocket}
          disabled={setAutopilot.isPending}
          onPress={() => {
            setAutopilot.mutate(autopilotOn(search));
          }}
        />
      ))}
    </>
  );
}

/**
 * One step: its icon and name, a green "✓ Done" pill when done, and its hint and "Do it" while
 * open. The next step to do is gold, so you know where to go.
 */
function StepRow({
  step,
  next,
  onAchievements,
}: {
  step: SetupStep;
  next: boolean;
  onAchievements: () => void;
}) {
  const t = useTranslations('Setup');
  const { id, done } = step;
  return (
    <View style={[styles.step, next && styles.next]}>
      <View style={styles.stepHead}>
        <Icon icon={STEP_ICONS[id]} size="sm" color={done ? colors.green : colors.text} />
        <Text
          style={styles.stepName}
          accessibilityLabel={`${t(`steps.${id}`)}: ${done ? t('done') : t('notDone')}`}
        >
          {t(`steps.${id}`)}
          {!done && id === 'achievements' && (
            <Text style={styles.muted}>
              {' '}
              {t('factsOf', { count: step.count ?? 0, needed: ACHIEVEMENTS_NEEDED })}
            </Text>
          )}
          {!done && id === 'personal' && step.of !== undefined && (
            <Text style={styles.muted}>
              {' '}
              {t('factsOf', { count: step.filled ?? 0, needed: step.of })}
            </Text>
          )}
        </Text>
        {done ? (
          <View style={styles.donePill}>
            <Icon icon={Check} size="xs" color={colors.green} />
            <Text style={styles.doneText}>{t('done')}</Text>
          </View>
        ) : (
          <>
            {next && <Text style={styles.nextText}>{t('nextStep')}</Text>}
            <GuideButton id={STEP_GUIDE[id]} />
          </>
        )}
      </View>
      {!done && (
        <>
          <Text style={styles.muted}>
            {id === 'personal' && step.missing?.length
              ? t('missing', {
                  fields: step.missing.map((field) => t(`fields.${field}`)).join(', '),
                })
              : t(`hints.${id}`)}
          </Text>
          <View style={styles.buttons}>
            {id === 'autopilot' && <AutopilotDoIt />}
            {id !== 'autopilot' && (
              <TipButton
                label={t('doIt')}
                tip={t(`hints.${id}`)}
                tone="gold"
                lead={STEP_ICONS[id]}
                onPress={() => {
                  if (id === 'achievements') onAchievements();
                  else router.push(STEP_ROUTES[id]);
                }}
              />
            )}
          </View>
        </>
      )}
    </View>
  );
}

/**
 * "Finish your set-up" on the Me tab: the ring and the steps, done ones with a green ✓ Done,
 * the same as the website. It hides itself at 100%. `compact` (Welcome) shows only the ring and
 * points to the Me tab, because Welcome must be finished before the other screens.
 */
export function SetupCard({ compact = false }: { compact?: boolean }) {
  const t = useTranslations('Setup');
  const { progress, loading } = useSetupProgress();
  const profile = useMyProfile().data;
  const [offer, setOffer] = useState(false);
  if (loading || progress.percent === 100) return null;
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <SetupRing percent={progress.percent} />
        <View style={styles.grow}>
          <Text accessibilityRole="header" style={styles.title}>
            {t('title')}
          </Text>
          <Text style={styles.muted}>
            {t('count', { done: progress.done, total: progress.total })}
          </Text>
          {compact && <Text style={styles.muted}>{t('onMeTab')}</Text>}
        </View>
      </View>
      {!compact && (
        <>
          {progress.steps.map((step) => (
            <StepRow
              key={step.id}
              step={step}
              next={step.id === progress.steps.find((s) => !s.done)?.id}
              onAchievements={() => {
                if (profile?.resumeText.trim()) setOffer(true);
                else router.push(STEP_ROUTES.resume);
              }}
            />
          ))}
          <Text style={styles.muted}>{t('neverBlocks')}</Text>
        </>
      )}
      <Sheet
        open={offer}
        title={t('steps.achievements')}
        onClose={() => {
          setOffer(false);
        }}
      >
        {profile && (
          <AchievementOffer
            profile={profile}
            explainEmpty
            onClose={() => {
              setOffer(false);
            }}
          />
        )}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 12, padding: 14, gap: 10 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  muted: { fontSize: 13, lineHeight: 18, color: colors.muted, fontWeight: '400' },
  ringText: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  percent: { fontSize: 13, fontWeight: '700', color: colors.text },
  step: {
    gap: 4,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  next: {
    backgroundColor: colors.orangeBg,
    borderRadius: 8,
    borderTopColor: colors.gold,
    borderTopWidth: 2,
    paddingHorizontal: 6,
    paddingBottom: 6,
  },
  nextText: { fontSize: 11, fontWeight: '700', color: colors.orange },
  donePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.greenBg,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  doneText: { fontSize: 12, fontWeight: '600', color: colors.green },
  stepName: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
  buttons: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
});
