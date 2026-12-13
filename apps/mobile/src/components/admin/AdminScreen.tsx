import {
  useAdminOverview,
  useApproveKeyRequest,
  useDenyKeyRequest,
  useKeyPool,
} from '@jobsearch/data';
import { Check, X } from 'lucide-react-native';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { TipButton } from '../people/ui';

const COUNTS = [
  'users',
  'newThisWeek',
  'activeThisWeek',
  'withJobKey',
  'importsToday',
  'jobsAddedToday',
  'jobsRemovedLastNight',
] as const;

/** Today's numbers. Admins see counts only, never a user's data. */
function OverviewCard() {
  const t = useTranslations('Admin');
  const overview = useAdminOverview();
  return (
    <Card title={t('overview')}>
      {overview.data ? (
        COUNTS.map((key) => (
          <View key={key} style={s.row}>
            <Text style={[s.text, { flex: 1 }]}>{t(`counts.${key}`)}</Text>
            <Text style={s.label}>{overview.data[key]}</Text>
          </View>
        ))
      ) : (
        <TabState error={overview.error} loadingLabel={t('loading')} />
      )}
    </Card>
  );
}

/** People asking for a lent JobsPipe key: approve or deny each. */
function KeyRequestsCard() {
  const t = useTranslations('Admin');
  const errorText = useErrorText();
  const pool = useKeyPool();
  const approve = useApproveKeyRequest();
  const deny = useDenyKeyRequest();
  const busy = approve.isPending || deny.isPending;
  const error = approve.error ?? deny.error;
  return (
    <Card title={t('requests')}>
      {pool.data ? (
        <>
          <Text style={s.muted}>{t('poolFree', { free: pool.data.free })}</Text>
          {pool.data.requests.length === 0 && <Text style={s.muted}>{t('noRequests')}</Text>}
          {pool.data.requests.map((request) => (
            <View key={request.id} style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={s.text}>{request.name}</Text>
                <Text style={s.muted}>{request.email}</Text>
              </View>
              <TipButton
                label={t('approve', { name: request.name })}
                tip={t('approve', { name: request.name })}
                icon={Check}
                tone="yes"
                disabled={busy || pool.data.free === 0}
                onPress={() => {
                  approve.mutate(request.id);
                }}
              />
              <TipButton
                label={t('deny', { name: request.name })}
                tip={t('deny', { name: request.name })}
                icon={X}
                tone="no"
                disabled={busy}
                onPress={() => {
                  deny.mutate({ id: request.id });
                }}
              />
            </View>
          ))}
          <ErrorLine text={error && errorText(error)} />
        </>
      ) : (
        <TabState error={pool.error} loadingLabel={t('loading')} />
      )}
    </Card>
  );
}

/** Me > Admin (admins only): counts and key requests. Users, queues and the rest stay on the web. */
export function AdminScreen() {
  const t = useTranslations('Admin');
  const overview = useAdminOverview();
  const pool = useKeyPool();
  return (
    <ScrollView
      contentContainerStyle={{ padding: 12, gap: 12 }}
      refreshControl={
        <RefreshControl
          refreshing={overview.isRefetching || pool.isRefetching}
          onRefresh={() => {
            void overview.refetch();
            void pool.refetch();
          }}
        />
      }
    >
      <OverviewCard />
      <KeyRequestsCard />
      <Text style={[s.muted, { paddingHorizontal: 4 }]}>{t('webNote')}</Text>
    </ScrollView>
  );
}
