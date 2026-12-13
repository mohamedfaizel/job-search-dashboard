import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslations } from 'use-intl';
import { JobDetails } from '../../components/JobDetails';
import { JobHeaderActions } from '../../components/JobHeaderActions';

/** One job, opened from the list, with Bookmark and Hide in the black bar. */
export default function JobScreen() {
  const t = useTranslations('Job');
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <Stack.Screen
        options={{ title: t('title'), headerRight: () => <JobHeaderActions id={id} /> }}
      />
      <JobDetails id={id} />
    </>
  );
}
