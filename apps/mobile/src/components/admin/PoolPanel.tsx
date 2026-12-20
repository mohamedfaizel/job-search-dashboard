import { useApproveKeyRequest, useDenyKeyRequest, useKeyPool } from '@jobsearch/data';
import { Check, X } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { OpenOnWeb } from '../ui/OpenOnWeb';
import { TipButton } from '../ui/TipButton';
import { Stat } from './parts';

/** Admin › Key pool: the lent JobsPipe keys as counts, and the people asking for one. */
export function PoolPanel() {
  const t = useTranslations('Admin');
  const errorText = useErrorText();
  const pool = useKeyPool();
  const approve = useApproveKeyRequest();
  const deny = useDenyKeyRequest();
  if (!pool.data) return <TabState error={pool.error} loadingLabel={t('loading')} />;
  const data = pool.data;
  const busy = approve.isPending || deny.isPending;
  const error = approve.error ?? deny.error;
  return (
    <>
      <Card title={t('requests')}>
        <Text style={s.muted}>{t('poolFree', { free: data.free })}</Text>
        {data.requests.length === 0 && <Text style={s.muted}>{t('noRequests')}</Text>}
        {data.requests.map((request) => (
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
              disabled={busy || data.free === 0}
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
      </Card>
      <Card title={t('pool.title')} guide="adminKeyPool">
        <Stat label={t('pool.free')} value={data.free} />
        <Stat label={t('pool.assigned')} value={data.assigned} />
        <Stat label={t('pool.empty')} value={data.empty} />
        <Stat label={t('pool.limit')} value={data.limit} />
        <Text style={s.muted}>{t('pool.addOnWeb')}</Text>
        <OpenOnWeb path="/admin?tab=keys" />
      </Card>
    </>
  );
}
