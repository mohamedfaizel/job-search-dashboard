import type { ApplyQueueItem, QueueAction, QueueUndo } from '@jobsearch/data';
import {
  jobResumeUrl,
  useApplyQueue,
  useApplyQueuePrompt,
  useQueueActions,
  useQueueKitRun,
  useSaveApplyQueueReply,
  useWriteApplyQueueKits,
} from '@jobsearch/data';
import { router } from 'expo-router';
import { Check, ExternalLink, EyeOff, FileText, Mail, Sparkles, X } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { downloadPdfs } from '../../lib/downloads';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { GoneMark } from '../GoneMark';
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

/** Ready or No kit yet, as a small coloured chip. */
function KitChip({ ready }: { ready: boolean }) {
  const t = useTranslations('Today');
  return (
    <Text
      style={{
        alignSelf: 'flex-start',
        borderRadius: 999,
        paddingHorizontal: 8,
        fontSize: 12,
        fontWeight: '600',
        overflow: 'hidden',
        color: ready ? colors.green : colors.orange,
        backgroundColor: ready ? colors.greenBg : colors.orangeBg,
      }}
    >
      {ready ? t('kitReady') : t('kitWaiting')}
    </Text>
  );
}

/**
 * One queued job: number, title, company and kit chip, then one row of icons under it: CV, CL,
 * the job ad, ✓ Applied, Hide and ✕. No move arrows: the number is the order you added jobs.
 */
function QueueRow({
  item,
  busy,
  onAction,
}: {
  item: ApplyQueueItem;
  busy: boolean;
  onAction: (action: QueueAction, item: ApplyQueueItem) => void;
}) {
  const t = useTranslations('Today');
  const [saved, setSaved] = useState<'yes' | 'failed' | null>(null);
  const base = jobResumeUrl(item.jobId);
  // The API names each file (CV_Acme_Developer.pdf, CL_Acme.pdf); these are only the fallback.
  const save = (file: 'resume' | 'cover-letter') => {
    downloadPdfs([{ url: `${base}/${file}.pdf`, name: `${file}.pdf` }]).then(
      (done) => {
        setSaved(done ? 'yes' : null);
      },
      () => {
        setSaved('failed');
      },
    );
  };
  const { url } = item;
  return (
    <View style={[s.row, { flexWrap: 'wrap' }]}>
      <Tip text={t('openJobTip')}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            router.push(`/job/${item.jobId}?tab=kit`);
          }}
          style={{ flex: 1, minHeight: 44, justifyContent: 'center', gap: 2 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[s.text, { flexShrink: 1 }]}>
              {item.number}. {item.title} · {item.company}
            </Text>
            <GoneMark job={item} />
          </View>
          <KitChip ready={item.ready} />
          {saved && (
            <Text accessibilityRole={saved === 'failed' ? 'alert' : 'text'} style={s.muted}>
              {saved === 'yes' ? t('downloaded') : t('downloadFailed')}
            </Text>
          )}
        </Pressable>
      </Tip>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 6, width: '100%' }}>
        <TipButton
          label={t('cv', { title: item.title })}
          tip={item.ready ? t('cvTip') : t('downloadNoKit')}
          icon={FileText}
          disabled={!item.ready}
          onPress={() => {
            save('resume');
          }}
        />
        <TipButton
          label={t('cl', { title: item.title })}
          tip={item.ready ? t('clTip') : t('downloadNoKit')}
          icon={Mail}
          disabled={!item.ready}
          onPress={() => {
            save('cover-letter');
          }}
        />
        {url && (
          <TipButton
            label={t('posting', { title: item.title })}
            tip={t('postingTip')}
            icon={ExternalLink}
            onPress={() => {
              void Linking.openURL(url);
            }}
          />
        )}
        <TipButton
          label={t('applied', { title: item.title })}
          tip={t('appliedTip')}
          tone="yes"
          icon={Check}
          disabled={busy}
          onPress={() => {
            onAction('applied', item);
          }}
        />
        <TipButton
          label={t('hide', { title: item.title })}
          tip={t('hideTip')}
          icon={EyeOff}
          disabled={busy}
          onPress={() => {
            onAction('hidden', item);
          }}
        />
        <TipButton
          label={t('unqueue', { title: item.title })}
          tip={t('unqueueTip')}
          tone="no"
          icon={X}
          disabled={busy}
          onPress={() => {
            onAction('removed', item);
          }}
        />
      </View>
    </View>
  );
}

/** For five seconds after ✓, Hide or ✕: what happened, with Undo. */
function UndoBar({ last, onUndo }: { last: QueueUndo; onUndo: () => void }) {
  const t = useTranslations('Today');
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: colors.black,
        borderRadius: 8,
        paddingHorizontal: 12,
        minHeight: 44,
      }}
    >
      <Text style={{ flex: 1, color: '#fff' }} numberOfLines={2}>
        {t(`undo.${last.action}`, { title: last.item.title })}
      </Text>
      <Tip text={t('undo.hint')}>
        <Pressable
          accessibilityRole="button"
          onPress={onUndo}
          style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
        >
          <Text style={{ color: colors.gold, fontWeight: '700' }}>{t('undo.button')}</Text>
        </Pressable>
      </Tip>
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
  const actions = useQueueActions();
  const write = useWriteApplyQueueKits();
  const run = useQueueKitRun();
  const items = queue.data ?? [];
  const busy = actions.busy;
  const waiting = items.filter((item) => !item.ready).length;
  const reason = write.data?.reason ?? (run && !run.running ? run.reason : null);
  const error = queue.error ?? actions.error ?? write.error;
  return (
    <Card title={t('queueTitle', { count: items.length })} guide="applyQueue">
      {queue.isPending && <Text style={s.muted}>{t('loading')}</Text>}
      {queue.data && items.length === 0 && <Text style={s.muted}>{t('queueEmpty')}</Text>}
      {items.map((item) => (
        <QueueRow key={item.jobId} item={item} busy={busy} onAction={actions.run} />
      ))}
      {actions.last && (
        <UndoBar
          last={actions.last}
          onUndo={() => {
            void actions.undo();
          }}
        />
      )}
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
