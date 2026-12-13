import { ScrollView } from 'react-native';
import { ApplyQueueCard } from './ApplyQueueCard';
import { OneClickCard } from './OneClickCard';

/** The Today tab (the website's Quick panel): jobs that need one click, then your Apply queue. */
export function TodayScreen() {
  return (
    <ScrollView
      contentContainerStyle={{ padding: 12, gap: 12 }}
      keyboardShouldPersistTaps="handled"
    >
      <OneClickCard />
      <ApplyQueueCard />
    </ScrollView>
  );
}
