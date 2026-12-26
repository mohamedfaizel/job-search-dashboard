import type { Job, JobInsights } from '@jobsearch/data';
import { chromePrompt, useJobRewrite, useSavedAnswers } from '@jobsearch/data';
import * as Clipboard from 'expo-clipboard';
import type { LucideIcon } from 'lucide-react-native';
import {
  ChevronDown,
  ChevronUp,
  FileUser,
  Mail,
  MessageSquareText,
  Send,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../../lib/theme';
import { Icon } from '../../Icon';
import { Tip } from '../../ui/Tip';

export type KitSection = 'cv' | 'cover' | 'answer';

/**
 * The four Apply cards on the phone, 2 by 2, like the website: a tap on CV, Cover letter or
 * Questions opens its section under the cards; Apply opens the posting and copies the Claude in
 * Chrome prompt.
 */
export function KitCards({
  job,
  insights,
  open,
  onToggle,
}: {
  job: Job;
  insights: JobInsights;
  open: KitSection | null;
  onToggle: (section: KitSection) => void;
}) {
  const t = useTranslations('Kit.cards');
  const rewrite = useJobRewrite(insights.jobId);
  const saved = useSavedAnswers();
  const [copied, setCopied] = useState(false);
  const score = rewrite.data?.scoreAfter ?? insights.jobResume?.score ?? insights.score;
  const changes = rewrite.data?.changes.filter((c) => c.keep).length;
  const hasCover = (insights.jobResume?.coverLetter.trim() ?? '') !== '';
  const url = job.url;
  return (
    <View style={st.grid}>
      <ToggleCard
        icon={FileUser}
        title={t('cv')}
        open={open === 'cv'}
        onPress={() => {
          onToggle('cv');
        }}
      >
        {score !== null && (
          <Text accessibilityLabel={t('scoreLabel', { score: Math.round(score) })} style={st.score}>
            {Math.round(score)}%
          </Text>
        )}
        {changes !== undefined && <Text style={st.chip}>{t('changes', { count: changes })}</Text>}
      </ToggleCard>
      <ToggleCard
        icon={Mail}
        title={t('cover')}
        open={open === 'cover'}
        onPress={() => {
          onToggle('cover');
        }}
      >
        <Text style={st.muted}>{hasCover ? t('coverReady') : t('coverNotYet')}</Text>
      </ToggleCard>
      <ToggleCard
        icon={MessageSquareText}
        title={t('answer')}
        open={open === 'answer'}
        onPress={() => {
          onToggle('answer');
        }}
      >
        <Text style={st.muted}>{t('saved', { count: saved.data?.length ?? 0 })}</Text>
      </ToggleCard>
      <Tip text={url ? t('applyTip') : t('noLink')}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('apply')}
          disabled={!url}
          onPress={() => {
            void Clipboard.setStringAsync(chromePrompt(job)).then(() => {
              setCopied(true);
            });
            if (url) void Linking.openURL(url);
          }}
          style={[st.card, st.applyCard]}
        >
          <View style={st.head}>
            <View style={[st.badge, st.applyBadge]}>
              <Icon icon={Send} size="sm" color={colors.black} />
            </View>
            <Text style={[st.title, st.applyTitle]}>{t('apply')}</Text>
          </View>
          {url ? (
            (['step1', 'step2', 'step3'] as const).map((key, i) => (
              <Text key={key} style={st.step}>
                {i + 1}. {t(key)}
              </Text>
            ))
          ) : (
            <Text style={st.step}>{t('noLink')}</Text>
          )}
          {copied && (
            <Text accessibilityRole="alert" style={st.copied}>
              {t('copied')}
            </Text>
          )}
        </Pressable>
      </Tip>
    </View>
  );
}

function ToggleCard({
  icon,
  title,
  open,
  onPress,
  children,
}: {
  icon: LucideIcon;
  title: string;
  open: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('Kit.cards');
  return (
    <Tip text={open ? t('hide') : t('show')}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        onPress={onPress}
        style={[st.card, open && st.open]}
      >
        <View style={st.head}>
          <View style={st.badge}>
            <Icon icon={icon} size="sm" color={colors.gold} />
          </View>
          <Text style={[st.title, st.grow]} numberOfLines={2}>
            {title}
          </Text>
          <View style={[st.chev, open && st.chevOpen]}>
            <Icon icon={open ? ChevronUp : ChevronDown} size="xs" color={colors.text} />
          </View>
        </View>
        {children}
      </Pressable>
    </Tip>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: {
    width: '48.5%',
    minHeight: 104,
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 10,
    gap: 6,
  },
  open: { borderWidth: 2, borderColor: colors.gold },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 14, fontWeight: '700', color: colors.text },
  grow: { flex: 1 },
  chev: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevOpen: { backgroundColor: colors.gold, borderColor: colors.gold },
  score: { fontSize: 22, fontWeight: '800', color: colors.text },
  chip: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    borderColor: colors.gold,
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 12,
    fontWeight: '600',
    color: '#92400E',
    overflow: 'hidden',
  },
  muted: { fontSize: 13, color: colors.muted },
  applyCard: { backgroundColor: colors.black, borderColor: colors.black },
  applyBadge: { backgroundColor: colors.gold },
  applyTitle: { color: colors.gold },
  step: { fontSize: 12, color: '#E2E8F0' },
  copied: { fontSize: 12, color: colors.gold },
});
