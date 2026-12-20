import type { ApplyQueueItem } from '@jobsearch/data';
import {
  jobResumeUrl,
  useApplyQueue,
  useApplyQueuePrompt,
  useChangeApplyQueue,
  useMoveInApplyQueue,
  useQueueKitRun,
  useSaveApplyQueueReply,
  useWriteApplyQueueKits,
} from '@jobsearch/data';
import { router } from 'expo-router';
import { ArrowDown, ArrowUp, Check, Download, Sparkles, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { downloadPdfs } from '../../lib/downloads';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { GoneMark } from '../GoneMark';
import { IconText } from '../Icon';
import { Card, CopyShare, tabStyles as s } from '../job/parts';
import { Tip } from '../ui/Tip';
import { TipButton } from '../ui/TipButton';

/** What "Write all with my key" writes: everything, and your master resume when it fits 90%+. */
export const WRITE_ALL = { resume: true, cover: true, answers: true, masterMin: 90 } as const;

/** Why a kits run wrote nothing, as the API says it. Anything else gets a general line. */
const REASONS = ['NO_KEY', 'KEY_REFUSED', 'NO_RESUME', 'NONE_WRITTEN'] as const;
export function reasonKey(reason: string): (typeof REASONS)[number] | 'OTHER' {
  return REASONS.find((known) => known === reason) ?? 'OTHER';
}

/** One queued job: its number, title, kit state, and up, down and remove. */
function QueueRow({
  item,
  first,
  last,
  busy,
  onMove,
  onRemove,
}: {
  item: ApplyQueueItem;
  first: boolean;
  last: boolean;
  busy: boolean;
  onMove: (direction: 'UP' | 'DOWN') => void;
  onRemove: () => void;
}) {
  const t = useTranslations('Today');
  const [saved, setSaved] = useState<'yes' | 'failed' | null>(null);
  const base = jobResumeUrl(item.jobId);
  return (
    <View style={[s.row, { flexWrap: 'wrap' }]}>
      <Tip text={t('openJobTip')}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            router.push(`/job/${item.jobId}?tab=kit`);
          }}
          style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[s.text, { flexShrink: 1 }]}>
              {item.number}. {item.title} · {item.company}
            </Text>
            <GoneMark job={item} />
          </View>
          {item.ready ? (
            <IconText icon={Check} color={colors.green} style={[s.muted, { color: colors.green }]}>
              {t('kitReady')}
            </IconText>
          ) : (
            <Text style={s.muted}>{t('kitWaiting')}</Text>
          )}
          {saved && (
            <Text accessibilityRole={saved === 'failed' ? 'alert' : 'text'} style={s.muted}>
              {saved === 'yes' ? t('downloaded') : t('downloadFailed')}
            </Text>
          )}
        </Pressable>
      </Tip>
      <TipButton
        label={t('download', { title: item.title })}
        tip={item.ready ? t('downloadTip') : t('downloadNoKit')}
        icon={Download}
        disabled={!item.ready}
        onPress={() => {
          downloadPdfs([
            { url: `${base}/resume.pdf`, name: 'resume.pdf' },
            { url: `${base}/cover-letter.pdf`, name: 'cover-letter.pdf' },
          ]).then(
            (done) => {
              setSaved(done ? 'yes' : null);
            },
            () => {
              setSaved('failed');
            },
          );
        }}
      />
      <TipButton
        label={t('up', { title: item.title })}
        tip={t('upTip')}
        icon={ArrowUp}
        disabled={first || busy}
        onPress={() => {
          onMove('UP');
        }}
      />
      <TipButton
        label={t('down', { title: item.title })}
        tip={t('downTip')}
        icon={ArrowDown}
        disabled={last || busy}
        onPress={() => {
          onMove('DOWN');
        }}
      />
      <TipButton
        label={t('unqueue', { title: item.title })}
        tip={t('unqueueTip')}
        tone="no"
        icon={X}
        disabled={busy}
        onPress={onRemove}
      />
    </View>
  );
}

/** The free way: copy the prompt to your AI chat, then paste its answer back. */
function ChatPrompt() {
  const t = useTranslations('Today');
  const errorText = useErrorText();
  const prompt = useApplyQueuePrompt();
  const save = useSaveApplyQueueReply();
  const [reply, setReply] = useState('');
  if (!prompt.data?.prompt) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{t('promptTitle')}</Text>
      <Text style={s.muted}>{t('promptHint', { count: prompt.data.jobIds.length })}</Text>
      <CopyShare text={prompt.data.prompt} title={t('promptTitle')} />
      <TextInput
        accessibilityLabel={t('replyLabel')}
        placeholder={t('replyLabel')}
        multiline
        value={reply}
        onChangeText={setReply}
        style={[s.input, { minHeight: 96, textAlignVertical: 'top', paddingTop: 10 }]}
      />
      <TipButton
        label={t('replySave')}
        tip={t('replySaveTip')}
        tone="dark"
        disabled={save.isPending || reply.trim() === ''}
        onPress={() => {
          save.mutate(reply.trim(), {
            onSuccess: () => {
              setReply('');
            },
          });
        }}
      />
      {save.isError && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(save.error)}
        </Text>
      )}
    </View>
  );
}

/**
 * The Apply queue: the jobs you lined up, in order. Kits get written with your own AI key
 * ("Write all with my key"), or for free through your AI chat with the prompt below it.
 */
export function ApplyQueueCard() {
  const t = useTranslations('Today');
  const errorText = useErrorText();
  const queue = useApplyQueue();
  const change = useChangeApplyQueue();
  const move = useMoveInApplyQueue();
  const write = useWriteApplyQueueKits();
  const run = useQueueKitRun();
  const items = queue.data ?? [];
  const busy = change.isPending || move.isPending;
  const waiting = items.filter((item) => !item.ready).length;
  const reason = write.data?.reason ?? (run && !run.running ? run.reason : null);
  const error = queue.error ?? change.error ?? move.error ?? write.error;
  return (
    <Card title={t('queueTitle', { count: items.length })} guide="applyQueue">
      {queue.isPending && <Text style={s.muted}>{t('loading')}</Text>}
      {queue.data && items.length === 0 && <Text style={s.muted}>{t('queueEmpty')}</Text>}
      {items.map((item, i) => (
        <QueueRow
          key={item.jobId}
          item={item}
          first={i === 0}
          last={i === items.length - 1}
          busy={busy}
          onMove={(direction) => {
            move.mutate({ jobId: item.jobId, direction });
          }}
          onRemove={() => {
            change.mutate({ jobIds: [item.jobId], remove: true });
          }}
        />
      ))}
      {waiting > 0 && (
        <>
          <TipButton
            label={
              run?.running ? t('writing', { done: run.done, total: run.total }) : t('writeAll')
            }
            tip={t('writeAllTip')}
            tone="dark"
            lead={run?.running ? undefined : Sparkles}
            disabled={write.isPending || run?.running === true}
            onPress={() => {
              write.mutate({ ...WRITE_ALL });
            }}
          />
          {reason && <Text style={s.error}>{t(`reasons.${reasonKey(reason)}`)}</Text>}
          <ChatPrompt />
        </>
      )}
      {error && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(error)}
        </Text>
      )}
    </Card>
  );
}
