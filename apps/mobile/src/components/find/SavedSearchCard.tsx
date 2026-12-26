import type { SavedSearch, ScheduleFrequency } from '@jobsearch/data';
import {
  SCHEDULE_FREQUENCIES,
  useAlertSetup,
  useRunSavedSearch,
  useSetAutopilot,
  useSetSchedule,
} from '@jobsearch/data';
import { ChevronDown, ChevronRight, ExternalLink, Play } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, Switch, Text, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { ChoiceChips } from '../ChoiceChips';
import { IconText } from '../Icon';
import { Card, tabStyles as s } from '../job/parts';
import { Tip } from '../ui/Tip';
import { TipButton } from '../ui/TipButton';

/** The search's places, in the app's names: "Arbeitsagentur, JobsPipe". */
export function useSourceNames() {
  const t = useTranslations('Find.sources');
  return (search: Pick<SavedSearch, 'source' | 'extraSources'>) =>
    [search.source, ...search.extraSources].map((source) => t(source)).join(', ');
}

/** A saved search's Autopilot rules as they are, to save with one change. */
const rulesOf = (search: SavedSearch) => ({
  id: search.id,
  autopilot: search.autopilot,
  autoQueueFitMin: search.autoQueueFitMin,
  autoQueueNeedsVisa: search.autoQueueNeedsVisa,
  autoHideFitBelow: search.autoHideFitBelow,
  autoQueueMaxPerDay: search.autoQueueMaxPerDay,
  autoKits: search.autoKits,
  kitScoreTarget: search.kitScoreTarget,
});

type KitPatch = Partial<Pick<SavedSearch, 'kitRewrite' | 'kitWriteAnswers' | 'kitWriteCover'>>;

/**
 * Autopilot's kits on the phone: rewrite your master resume (recommended) or write a new one,
 * and whether form answers and cover letters are written too. The resume is always written.
 */
function KitChoices({
  search,
  disabled,
  onChange,
}: {
  search: SavedSearch;
  disabled: boolean;
  onChange: (patch: KitPatch) => void;
}) {
  const t = useTranslations('Find.kits');
  const parts = [
    ['kitWriteAnswers', 'answers'],
    ['kitWriteCover', 'cover'],
  ] as const;
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{t('resume')}</Text>
      <ChoiceChips
        options={['rewrite', 'new'] as const}
        value={search.kitRewrite ? 'rewrite' : 'new'}
        label={(mode) => t(mode)}
        hint={(mode) => t(`${mode}Tip`)}
        disabled={disabled}
        onPick={(mode) => {
          onChange({ kitRewrite: mode === 'rewrite' });
        }}
      />
      <Text style={s.label}>{t('writes')}</Text>
      {parts.map(([key, name]) => (
        <View key={key} style={s.row}>
          <Text style={[s.text, { flex: 1 }]}>{t(name)}</Text>
          <Switch
            accessibilityLabel={t(name)}
            accessibilityHint={t(`${name}Tip`)}
            value={search[key]}
            disabled={disabled}
            trackColor={{ true: colors.gold, false: colors.line }}
            thumbColor={colors.white}
            onValueChange={(on) => {
              onChange({ [key]: on });
            }}
          />
        </View>
      ))}
    </View>
  );
}

/** The board alert emails for one search: how many came in, and a link to set one up. */
function AlertEmails({ searchId }: { searchId: number }) {
  const t = useTranslations('Find');
  const setup = useAlertSetup(searchId);
  if (!setup.data) {
    return <Text style={s.muted}>{setup.error ? t('alertsFailed') : t('loading')}</Text>;
  }
  if (setup.data.length === 0) return <Text style={s.muted}>{t('alertsNone')}</Text>;
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.muted}>{t('alertsIntro')}</Text>
      {setup.data.map((board) => (
        <View key={board.board} style={s.row}>
          <Text style={[s.text, { flex: 1 }]}>
            {board.name} ·{' '}
            {board.emails > 0
              ? t('alertsCount', { emails: board.emails, jobs: board.jobs })
              : t('alertsNotSet')}
          </Text>
          <Tip text={t('alertsSetUpTip', { board: board.name })}>
            <Pressable
              accessibilityRole="link"
              onPress={() => {
                void Linking.openURL(board.url);
              }}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <IconText icon={ExternalLink} after color={colors.black} style={s.label}>
                {t('alertsSetUp')}
              </IconText>
            </Pressable>
          </Tip>
        </View>
      ))}
    </View>
  );
}

/**
 * One saved search: where it looks, when it runs, Run now, the Autopilot switch, and its alert
 * emails. Making a search or changing its words stays on the website.
 */
export function SavedSearchCard({ search }: { search: SavedSearch }) {
  const t = useTranslations('Find');
  const format = useFormatter();
  const errorText = useErrorText();
  const sources = useSourceNames();
  const run = useRunSavedSearch();
  const schedule = useSetSchedule();
  const autopilot = useSetAutopilot();
  const [alertsOpen, setAlertsOpen] = useState(false);
  const last = search.lastRun;
  const error = run.error ?? schedule.error ?? autopilot.error;
  return (
    <Card title={search.name} guide="autopilot">
      <Text style={s.muted}>{sources(search)}</Text>
      <Text style={s.muted}>
        {last
          ? t('lastRun', {
              date: format.dateTime(new Date(last.startedAt), {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
              count: last.created,
            })
          : t('neverRun')}
      </Text>
      {run.data && <Text style={s.text}>{t('ranNow', { count: run.data.created })}</Text>}
      <View style={s.row}>
        <TipButton
          label={run.isPending ? t('running') : t('runNow')}
          tip={t('runNowTip')}
          tone="dark"
          lead={run.isPending ? undefined : Play}
          disabled={run.isPending}
          onPress={() => {
            run.mutate({ id: search.id });
          }}
        />
      </View>

      <Text style={s.label}>{t('schedule')}</Text>
      <ChoiceChips
        options={SCHEDULE_FREQUENCIES}
        value={search.schedule}
        label={(key: ScheduleFrequency) => t(`schedules.${key}`)}
        hint={(key: ScheduleFrequency) => t(`scheduleTips.${key}`, { time: search.runAt })}
        disabled={schedule.isPending}
        onPick={(key) => {
          schedule.mutate({ id: search.id, schedule: key, runAt: search.runAt });
        }}
      />

      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={s.label}>{t('autopilot')}</Text>
          <Text style={s.muted}>
            {t('autopilotRules', {
              fit: search.autoQueueFitMin,
              max: search.autoQueueMaxPerDay,
            })}
          </Text>
        </View>
        <Switch
          accessibilityLabel={t('autopilot')}
          accessibilityHint={t('autopilotTip')}
          value={search.autopilot}
          disabled={autopilot.isPending}
          trackColor={{ true: colors.gold, false: colors.line }}
          thumbColor={colors.white}
          onValueChange={(on) => {
            autopilot.mutate({ ...rulesOf(search), autopilot: on });
          }}
        />
      </View>
      {search.autopilot && search.autoKits && (
        <KitChoices
          search={search}
          disabled={autopilot.isPending}
          onChange={(patch) => {
            autopilot.mutate({ ...rulesOf(search), ...patch });
          }}
        />
      )}

      <Tip text={t('alertsTip')}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: alertsOpen }}
          onPress={() => {
            setAlertsOpen(!alertsOpen);
          }}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <IconText icon={alertsOpen ? ChevronDown : ChevronRight} style={s.label}>
            {t('alerts')}
          </IconText>
        </Pressable>
      </Tip>
      {alertsOpen && <AlertEmails searchId={search.id} />}

      {error && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(error)}
        </Text>
      )}
    </Card>
  );
}
