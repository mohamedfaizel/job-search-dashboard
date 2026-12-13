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
import { IconText } from '../Icon';
import { Card, tabStyles as s } from '../job/parts';
import { TipButton } from '../people/ui';
import { chipStyles } from './chips';

/** The search's places, in the app's names: "Arbeitsagentur, JobsPipe". */
export function useSourceNames() {
  const t = useTranslations('Find.sources');
  return (search: Pick<SavedSearch, 'source' | 'extraSources'>) =>
    [search.source, ...search.extraSources].map((source) => t(source)).join(', ');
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
          <Pressable
            accessibilityRole="link"
            accessibilityHint={t('alertsSetUpTip', { board: board.name })}
            onPress={() => {
              void Linking.openURL(board.url);
            }}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <IconText icon={ExternalLink} after color={colors.black} style={s.label}>
              {t('alertsSetUp')}
            </IconText>
          </Pressable>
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
    <Card title={search.name}>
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
      <View style={chipStyles.chips} accessibilityRole="radiogroup">
        {SCHEDULE_FREQUENCIES.map((key: ScheduleFrequency) => {
          const on = search.schedule === key;
          return (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: schedule.isPending }}
              accessibilityHint={t(`scheduleTips.${key}`, { time: search.runAt })}
              disabled={schedule.isPending}
              onPress={() => {
                schedule.mutate({ id: search.id, schedule: key, runAt: search.runAt });
              }}
              style={[chipStyles.chip, on && chipStyles.chipOn]}
            >
              <Text style={[chipStyles.chipText, on && chipStyles.chipTextOn]}>
                {t(`schedules.${key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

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
            autopilot.mutate({
              id: search.id,
              autopilot: on,
              autoQueueFitMin: search.autoQueueFitMin,
              autoQueueNeedsVisa: search.autoQueueNeedsVisa,
              autoHideFitBelow: search.autoHideFitBelow,
              autoQueueMaxPerDay: search.autoQueueMaxPerDay,
              autoKits: search.autoKits,
              kitScoreTarget: search.kitScoreTarget,
            });
          }}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: alertsOpen }}
        accessibilityHint={t('alertsTip')}
        onPress={() => {
          setAlertsOpen(!alertsOpen);
        }}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <IconText icon={alertsOpen ? ChevronDown : ChevronRight} style={s.label}>
          {t('alerts')}
        </IconText>
      </Pressable>
      {alertsOpen && <AlertEmails searchId={search.id} />}

      {error && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(error)}
        </Text>
      )}
    </Card>
  );
}
