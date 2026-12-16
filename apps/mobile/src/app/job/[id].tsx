import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslations } from 'use-intl';
import type { JobTab } from '../../components/JobDetails';
import { JOB_TABS, JobDetails } from '../../components/JobDetails';
import { JobHeaderActions } from '../../components/JobHeaderActions';

/** One job, opened from the list, with Bookmark and Hide in the black bar. */
export default function JobScreen() {
  const t = useTranslations('Job');
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  // /job/7?tab=kit (a job in the Apply queue) opens on its Apply kit.
  const startTab = JOB_TABS.find((known): known is JobTab => known === tab) ?? 'ad';
  return (
    <>
      <Stack.Screen
        options={{ title: t('title'), headerRight: () => <JobHeaderActions id={id} /> }}
      />
      <JobDetails id={id} startTab={startTab} />
    </>
  );
}
