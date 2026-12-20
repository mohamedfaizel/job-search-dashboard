import type { Job } from '@jobsearch/data';
import { useAiScoreEnabled, useJob, usePeopleEnabled, useUpdateJobStatus } from '@jobsearch/data';
import type { LucideIcon } from 'lucide-react-native';
import {
  Euro,
  ExternalLink,
  FileText,
  Gauge,
  Mail,
  Mic,
  Send,
  Sparkles,
  Users,
} from 'lucide-react-native';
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
import { GoneMark } from './GoneMark';
import { Icon } from './Icon';
import { AdText } from './job/AdText';
import { AiScoreTab } from './job/AiScoreTab';
import { ApplyKitTab } from './job/ApplyKitTab';
import { FitTab } from './job/FitTab';
import { InterviewTab } from './job/InterviewTab';
import { MessagesTab } from './job/MessagesTab';
import { SalaryTab } from './job/SalaryTab';
import { FitPill, placeOf } from './JobRow';
import { PeopleTab } from './people/PeopleTab';
import { StatusPicker } from './StatusPicker';
import { MenuPicker } from './ui/MenuPicker';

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

/** The job's tabs, daily use first. People shows only when it is on for you. */
export const JOB_TABS = [
  'ad',
  'fit',
  'kit',
  'interview',
  'salary',
  'messages',
  'people',
  'score',
] as const;
export type JobTab = (typeof JOB_TABS)[number];

/**
 * One job, like the website's popup: a tab menu on top. The Ad tab has the title, company,
 * Fit %, your tracker status (tap to move it), the link to the ad and the ad's text.
 */
export function JobDetails({ id, startTab = 'ad' }: { id: string; startTab?: JobTab }) {
  const t = useTranslations('Job');
  const tJobs = useTranslations('Jobs');
  const format = useFormatter();
  const errorText = useErrorText();
  const job = useJob(id);
  const status = useUpdateJobStatus();
  // The People tab is there only when the server says People is on for you.
  const peopleOn = usePeopleEnabled().data === true;
  // An admin can switch the AI score off for everyone (Admin › Limits).
  const aiScoreOn = useAiScoreEnabled().data !== false;
  const [picked, setTab] = useState<JobTab>(startTab);
  const tab = picked === 'score' && !aiScoreOn ? 'ad' : picked;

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

  const tabs = <Tabs tab={tab} people={peopleOn} aiScore={aiScoreOn} onChange={setTab} />;
  const other: Partial<Record<JobTab, ReactNode>> = {
    fit: <FitTab jobId={data.id} />,
    kit: <ApplyKitTab job={data} />,
    interview: <InterviewTab jobId={data.id} />,
    salary: <SalaryTab job={data} />,
    messages: <MessagesTab job={data} />,
    score: aiScoreOn ? <AiScoreTab jobId={data.id} /> : undefined,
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
        <View style={styles.titleLine}>
          <Text accessibilityRole="header" style={styles.title}>
            {data.title}
          </Text>
          <GoneMark job={data} />
        </View>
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
        {data.description ? (
          <AdText jobId={data.id} description={data.description} adLanguage={data.language} />
        ) : (
          <Text style={styles.text}>{t('noAd')}</Text>
        )}
      </View>

      <DeleteJob jobId={data.id} />
    </ScrollView>
  );
}

const TAB_ICONS: Record<JobTab, LucideIcon> = {
  ad: FileText,
  fit: Gauge,
  kit: Send,
  interview: Mic,
  salary: Euro,
  messages: Mail,
  people: Users,
  score: Sparkles,
};

/** One menu button for the tabs ("People ▾ 7 of 8"), so no tab hides off the screen. */
function Tabs({
  tab,
  people,
  aiScore,
  onChange,
}: {
  tab: JobTab;
  people: boolean;
  aiScore: boolean;
  onChange: (tab: JobTab) => void;
}) {
  const t = useTranslations('JobTabs');
  return (
    <MenuPicker
      title={t('menu')}
      tip={t(`tips.${tab}`)}
      value={tab}
      options={JOB_TABS.filter(
        (key) => (key !== 'people' || people) && (key !== 'score' || aiScore),
      ).map((key) => ({
        key,
        label: t(`tabs.${key}`),
        icon: TAB_ICONS[key],
      }))}
      onChange={onChange}
    />
  );
}

const styles = StyleSheet.create({
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  center: { flex: 1, justifyContent: 'center' },
  pad: { padding: 16 },
  page: { padding: 12, gap: 12 },
  card: { backgroundColor: colors.white, borderRadius: 12, padding: 16, gap: 6 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flexShrink: 1, fontSize: 20, fontWeight: '700', color: colors.text },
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
