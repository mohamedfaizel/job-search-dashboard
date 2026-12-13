import type { Job } from '@jobsearch/data';
import { useJob, usePeopleEnabled, useUpdateJobStatus } from '@jobsearch/data';
import { ExternalLink } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { colors } from '../lib/theme';
import { useErrorText } from '../lib/useErrorText';
import { DeleteJob } from './DeleteJob';
import { Icon } from './Icon';
import { AiScoreTab } from './job/AiScoreTab';
import { ApplyKitTab } from './job/ApplyKitTab';
import { FitTab } from './job/FitTab';
import { InterviewTab } from './job/InterviewTab';
import { MessagesTab } from './job/MessagesTab';
import { SalaryTab } from './job/SalaryTab';
import { FitPill, placeOf } from './JobRow';
import { PeopleTab } from './people/PeopleTab';
import { StatusPicker } from './StatusPicker';

/** "$90,000 – $120,000", or one end when only one is known. */
function Salary({ job }: { job: Job }) {
  const t = useTranslations('Job');
  const format = useFormatter();
  const money = (usd: number) =>
    format.number(usd, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const { salaryMinUsd: min, salaryMaxUsd: max } = job;
  const one = min ?? max;
  if (one === null) return null;
  const salary =
    min !== null && max !== null && min !== max ? `${money(min)} – ${money(max)}` : money(one);
  return <Text style={styles.text}>{t('salary', { salary })}</Text>;
}

/** The job's tabs, in the website popup's order. People shows only when it is on for you. */
export const JOB_TABS = [
  'ad',
  'fit',
  'kit',
  'interview',
  'salary',
  'messages',
  'score',
  'people',
] as const;
export type JobTab = (typeof JOB_TABS)[number];

/**
 * One job, like the website's popup: a row of tabs on top. The Ad tab has the title, company,
 * Fit %, your tracker status (tap to move it), the link to the ad and the ad's text.
 */
export function JobDetails({ id }: { id: string }) {
  const t = useTranslations('Job');
  const tJobs = useTranslations('Jobs');
  const format = useFormatter();
  const errorText = useErrorText();
  const job = useJob(id);
  const status = useUpdateJobStatus();
  // The People tab is there only when the server says People is on for you.
  const peopleOn = usePeopleEnabled().data === true;
  const [tab, setTab] = useState<JobTab>('ad');

  if (job.isPending) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.black} accessibilityLabel={tJobs('loading')} />
      </View>
    );
  }
  if (job.isError) {
    return (
      <Text accessibilityRole="alert" style={[styles.error, styles.pad]}>
        {errorText(job.error)}
      </Text>
    );
  }
  const data = job.data;
  const place = placeOf(data, tJobs);
  const url = data.url;
  // The status shown moves at once; the server's answer follows.
  const current = status.isPending ? status.variables.status : data.applicationStatus;

  const tabs = <Tabs tab={tab} people={peopleOn} onChange={setTab} />;
  const other: Partial<Record<JobTab, ReactNode>> = {
    fit: <FitTab jobId={data.id} />,
    kit: <ApplyKitTab jobId={data.id} />,
    interview: <InterviewTab jobId={data.id} />,
    salary: <SalaryTab job={data} />,
    messages: <MessagesTab job={data} />,
    score: <AiScoreTab jobId={data.id} />,
    people: peopleOn ? <PeopleTab jobId={data.id} /> : undefined,
  };
  const content = other[tab];
  if (content) {
    return (
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {tabs}
        {content}
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      {tabs}
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>
          {data.title}
        </Text>
        <Text style={styles.company}>{data.company.name}</Text>
        {place !== '' && <Text style={styles.muted}>{place}</Text>}
        <View style={styles.facts}>
          <FitPill score={data.fitScore} estimate={data.fitEstimate} />
          <Text style={styles.muted}>
            {t('posted', {
              date: format.dateTime(new Date(data.postedAt), { dateStyle: 'medium' }),
            })}
          </Text>
        </View>
        <Salary job={data} />
        {data.skills.length > 0 && (
          <Text style={styles.muted}>{t('skills', { skills: data.skills.join(', ') })}</Text>
        )}
        {url && (
          <Pressable
            accessibilityRole="link"
            onPress={() => {
              void Linking.openURL(url);
            }}
            style={styles.button}
          >
            <View style={styles.iconRow}>
              <Text style={styles.buttonText}>{t('openAd')}</Text>
              <Icon icon={ExternalLink} size="sm" color={colors.black} />
            </View>
          </Pressable>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>{t('status')}</Text>
        <StatusPicker
          value={current}
          busy={status.isPending}
          onChange={(next) => {
            status.mutate({ id: data.id, status: next });
          }}
        />
        {status.isError && (
          <Text accessibilityRole="alert" style={styles.error}>
            {errorText(status.error)}
          </Text>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>{t('ad')}</Text>
        <Text selectable style={styles.text}>
          {data.description ?? t('noAd')}
        </Text>
      </View>

      <DeleteJob jobId={data.id} />
    </ScrollView>
  );
}

/** The tab row: chips you can scroll sideways, the open one black with gold text. */
function Tabs({
  tab,
  people,
  onChange,
}: {
  tab: JobTab;
  people: boolean;
  onChange: (tab: JobTab) => void;
}) {
  const t = useTranslations('JobTabs.tabs');
  const tips = useTranslations('JobTabs.tips');
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      contentContainerStyle={styles.tabs}
    >
      {JOB_TABS.filter((key) => key !== 'people' || people).map((key) => (
        <Pressable
          key={key}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === key }}
          accessibilityHint={tips(key)}
          onPress={() => {
            onChange(key);
          }}
          style={[styles.tab, tab === key && styles.tabOn]}
        >
          <Text style={[styles.tabText, tab === key && styles.tabTextOn]}>{t(key)}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabs: { gap: 6 },
  tab: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabOn: { backgroundColor: colors.black },
  tabText: { fontSize: 15, fontWeight: '600', color: colors.text },
  tabTextOn: { color: colors.gold },
  center: { flex: 1, justifyContent: 'center' },
  pad: { padding: 16 },
  page: { padding: 12, gap: 12 },
  card: { backgroundColor: colors.white, borderRadius: 12, padding: 16, gap: 6 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  company: { fontSize: 16, color: colors.text },
  muted: { fontSize: 14, color: colors.muted },
  facts: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  heading: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 4 },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  error: { fontSize: 14, color: colors.redText, marginTop: 6 },
  button: {
    backgroundColor: colors.gold,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  buttonText: { color: colors.black, fontSize: 15, fontWeight: '700' },
});
