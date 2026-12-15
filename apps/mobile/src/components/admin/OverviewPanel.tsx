import { useAdminOverview } from '@jobsearch/data';
import { Text } from 'react-native';
import { useTranslations } from 'use-intl';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { Stat } from './parts';

const COUNTS = [
  'users',
  'newThisWeek',
  'activeThisWeek',
  'withJobKey',
  'importsToday',
  'jobsAddedToday',
  'jobsRemovedLastNight',
] as const;

/** Admin › Overview: today's numbers and the server's parts. Counts only, never a user's data. */
export function OverviewPanel() {
  const t = useTranslations('Admin');
  const tp = useTranslations('AdminPanels.overview');
  const overview = useAdminOverview();
  if (!overview.data) return <TabState error={overview.error} loadingLabel={t('loading')} />;
  const data = overview.data;
  return (
    <>
      <Card title={t('overview')}>
        {COUNTS.map((key) => (
          <Stat key={key} label={t(`counts.${key}`)} value={data[key]} />
        ))}
      </Card>
      <Card title={tp('healthHeading')}>
        {data.health.map((check) => (
          <Stat
            key={check.service}
            label={tp(`service.${check.service}`)}
            value={t(`health.${check.state}`)}
          />
        ))}
        <Text style={s.muted}>{tp('healthNote')}</Text>
      </Card>
    </>
  );
}
