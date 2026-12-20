import { useAdminQueues, useFailedJobAction } from '@jobsearch/data';
import { RotateCcw, X } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { Box, TipButton } from '../ui/TipButton';
import { Stat } from './parts';

/** Admin › Queues: is background work moving? Counts only, plus the jobs that gave up. */
export function QueuesPanel() {
  const t = useTranslations('AdminPanels.queues');
  const format = useFormatter();
  const errorText = useErrorText();
  const queues = useAdminQueues();
  const retry = useFailedJobAction('retry');
  const remove = useFailedJobAction('remove');
  if (!queues.data) return <TabState error={queues.error} loadingLabel={t('loading')} />;
  const data = queues.data;
  const busy = retry.isPending || remove.isPending;
  const error = retry.error ?? remove.error;
  return (
    <>
      {data.alarm && (
        <Box tone="error">
          <Text accessibilityRole="alert" style={s.text}>
            {data.workers === 0 ? t('alarmWorkers') : t('alarmLag')}
          </Text>
        </Box>
      )}
      <Card>
        <Stat label={t('driver')} value={t(data.driver)} />
        <Stat label={t('redis')} value={data.redisOk ? t('redisOk') : t('redisDown')} />
        <Stat label={t('lag')} value={t('seconds', { count: data.lagSeconds })} />
        <Stat label={t('workers')} value={data.workers} />
      </Card>
      <Card title={t('tableHeading')} guide="adminQueues">
        {data.queues.map((queue) => (
          <Stat
            key={queue.queue}
            label={t.has(`queueName.${queue.queue}`) ? t(`queueName.${queue.queue}`) : queue.queue}
            value={`${queue.waiting} · ${queue.running} · ${queue.delayed} · ${queue.failed}`}
          />
        ))}
        <Text style={s.muted}>
          {[t('column.waiting'), t('column.running'), t('column.delayed'), t('column.failed')].join(
            ' · ',
          )}
        </Text>
      </Card>
      {data.failed.length === 0 && <Text style={s.muted}>{t('noFailed')}</Text>}
      {data.failed.length > 0 && (
        <Card title={t('failedHeading')}>
          {data.failed.map((job) => (
            <View key={job.id} style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={s.text}>
                  {job.kind} · {job.code}
                </Text>
                <Text style={s.muted}>
                  {format.dateTime(new Date(job.failedAt), {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </Text>
              </View>
              <TipButton
                label={t('retry')}
                tip={t('retry')}
                icon={RotateCcw}
                disabled={busy}
                onPress={() => {
                  retry.mutate(job.id);
                }}
              />
              <TipButton
                label={t('remove')}
                tip={t('remove')}
                icon={X}
                tone="no"
                disabled={busy}
                onPress={() => {
                  remove.mutate(job.id);
                }}
              />
            </View>
          ))}
          <ErrorLine text={error && errorText(error)} />
        </Card>
      )}
      <Text style={s.muted}>{t('note')}</Text>
    </>
  );
}
