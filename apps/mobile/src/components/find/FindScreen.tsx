import { useSavedSearches } from '@jobsearch/data';
import { RefreshControl, ScrollView, Text } from 'react-native';
import { useTranslations } from 'use-intl';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { SavedSearchCard } from './SavedSearchCard';
import { SearchTipsCard } from './SearchTipsCard';

/**
 * The Find tab (the website's Job Market): your saved searches, each with its places, schedule,
 * Run now, Autopilot and alert emails. Pull down to refresh.
 */
export function FindScreen() {
  const t = useTranslations('Find');
  const searches = useSavedSearches();
  return (
    <ScrollView
      contentContainerStyle={{ padding: 12, gap: 12 }}
      refreshControl={
        <RefreshControl
          refreshing={searches.isRefetching}
          onRefresh={() => {
            void searches.refetch();
          }}
        />
      }
    >
      <SearchTipsCard />
      {searches.data ? (
        searches.data.length === 0 ? (
          <Card title={t('emptyTitle')}>
            <Text style={s.muted}>{t('empty')}</Text>
          </Card>
        ) : (
          searches.data.map((search) => <SavedSearchCard key={search.id} search={search} />)
        )
      ) : (
        <TabState error={searches.error} loadingLabel={t('loading')} />
      )}
      <Text style={[s.muted, { paddingHorizontal: 4 }]}>{t('webNote')}</Text>
    </ScrollView>
  );
}
