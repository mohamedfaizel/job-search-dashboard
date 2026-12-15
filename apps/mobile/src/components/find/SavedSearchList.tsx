import { useSavedSearches } from '@jobsearch/data';
import { Text } from 'react-native';
import { useTranslations } from 'use-intl';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { SavedSearchCard } from './SavedSearchCard';

/**
 * Your saved searches, each with its places, schedule, Run now, Autopilot and alert emails. In
 * the Quick panel, like the website's side panel.
 */
export function SavedSearchList() {
  const t = useTranslations('Find');
  const searches = useSavedSearches();
  if (!searches.data) return <TabState error={searches.error} loadingLabel={t('loading')} />;
  return (
    <>
      {searches.data.length === 0 ? (
        <Card title={t('emptyTitle')}>
          <Text style={s.muted}>{t('empty')}</Text>
        </Card>
      ) : (
        searches.data.map((search) => <SavedSearchCard key={search.id} search={search} />)
      )}
      <Text style={[s.muted, { paddingHorizontal: 4 }]}>{t('webNote')}</Text>
    </>
  );
}
