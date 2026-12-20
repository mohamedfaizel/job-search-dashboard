import type { JobContact, OutreachStatus, OutreachThread } from '@jobsearch/data';
import {
  followUpInDays,
  OUTREACH_STATUS_ORDER,
  outreachStatusKey,
  outreachStepOpen,
  useDeleteOutreach,
  useOutreachThread,
  useSetOutreachFollowUp,
  useSetOutreachStatus,
  useStartFollowUp,
  useUndoOutreach,
} from '@jobsearch/data';
import { Check, Pencil, X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { Box, Confirm, peopleStyles as s, TipButton } from '../ui/TipButton';
import { GmailSendBox, GmailSendHistory } from './GmailSend';
import { MessageEditor } from './MessageEditor';
import { BackLink, PeopleError } from './PeopleError';

/** Preset reminder dates instead of a date picker (no new phone package). */
const PRESETS = [3, 7, 14] as const;

/** A hint the app found (a reply in Gmail, or no answer for 14 days): you confirm it or hide it. */
function Hint({
  text,
  yes,
  hide,
  busy,
  onYes,
  onHide,
}: {
  text: string;
  yes: string;
  hide: string;
  busy: boolean;
  onYes: () => void;
  onHide: () => void;
}) {
  return (
    <Box tone="warn">
      <View style={s.row}>
        <Text style={[s.warnText, s.grow]}>{text}</Text>
        <TipButton label={yes} tip={yes} tone="yes" icon={Check} disabled={busy} onPress={onYes} />
        <TipButton label={hide} tip={hide} tone="no" icon={X} onPress={onHide} />
      </View>
    </Box>
  );
}

/** "Next follow-up": 3 days, 1 week, 2 weeks or none. The reminder shows in the bell. */
function FollowUpPresets({ thread }: { thread: OutreachThread }) {
  const t = useTranslations('People.outreach');
  const format = useFormatter();
  const save = useSetOutreachFollowUp(thread.id);
  return (
    <View style={{ gap: 6 }}>
      <Text style={[s.small, s.bold]}>
        {t('nextFollowUp')}:{' '}
        {thread.followUpAt
          ? format.dateTime(new Date(thread.followUpAt), { dateStyle: 'medium' })
          : t('noReminder')}
      </Text>
      <View style={s.row}>
        {PRESETS.map((days) => {
          const label = t(`presets.${days}`);
          return (
            <TipButton
              key={days}
              label={label}
              tip={t('presetTip', { label })}
              disabled={save.isPending}
              onPress={() => {
                save.mutate(followUpInDays(days));
              }}
            />
          );
        })}
        <TipButton
          label={t('clearDate')}
          tip={t('noReminderTip')}
          tone={thread.followUpAt ? 'outline' : 'dark'}
          disabled={save.isPending || !thread.followUpAt}
          onPress={() => {
            save.mutate(null);
          }}
        />
      </View>
      {save.isError && <PeopleError error={save.error} />}
    </View>
  );
}

/** The dated history, newest first, as a timeline. */
function Timeline({ thread }: { thread: OutreachThread }) {
  const t = useTranslations('People.outreach');
  const format = useFormatter();
  return (
    <View style={[s.card, { gap: 6 }]}>
      <Text accessibilityRole="header" style={s.section}>
        {t('history').toUpperCase()}
      </Text>
      {thread.events.map((event) => (
        <View key={event.id} style={[s.row, { borderLeftWidth: 2, borderColor: colors.line }]}>
          <Text style={[s.text, s.grow, { paddingLeft: 8 }]}>{t(`event.${event.type}`)}</Text>
          <Text style={s.small}>
            {format.dateTime(new Date(event.at), { dateStyle: 'medium' })}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * One saved message on the phone (P3 and P4): its steps, what you record (sent, replied, no
 * response), the reminder presets, the reply hints and the timeline, and Send with Gmail when
 * it is on for you. Nothing is ever sent by itself.
 */
export function MessageView({
  threadId,
  contact,
  existing,
  onBack,
}: {
  threadId: number;
  contact: JobContact;
  existing: boolean;
  onBack: () => void;
}) {
  const t = useTranslations('People.outreach');
  const format = useFormatter();
  const query = useOutreachThread(threadId);
  const setStatus = useSetOutreachStatus(threadId);
  const followUp = useStartFollowUp(threadId);
  const undo = useUndoOutreach(threadId);
  const remove = useDeleteOutreach();
  const [picked, setPicked] = useState<number | null>(null);
  const [hidden, setHidden] = useState({ reply: false, none: false });
  const [asking, setAsking] = useState(false);
  const back = <BackLink label={t('back')} onPress={onBack} />;

  if (query.isPending) {
    return (
      <View style={s.page}>
        {back}
        <ActivityIndicator color={colors.black} accessibilityLabel={t('loading')} />
      </View>
    );
  }
  if (query.isError) {
    return (
      <View style={s.page}>
        {back}
        <PeopleError error={query.error} />
      </View>
    );
  }
  const thread = query.data;
  const steps = thread.steps;
  const step = steps.find((x) => x.step === (picked ?? steps.at(-1)?.step)) ?? steps.at(-1);
  const nextStep = thread.followUpCount + 1;
  const busy = setStatus.isPending || followUp.isPending || undo.isPending;
  const error = setStatus.error ?? followUp.error ?? undo.error ?? remove.error;
  const key = (status: OutreachStatus) => outreachStatusKey(status);
  const buttons = OUTREACH_STATUS_ORDER.filter((x) => thread.allowedStatuses.includes(x));
  const record = (status: OutreachStatus, at?: string) => {
    setStatus.mutate({ status, at });
  };

  return (
    <View style={s.page}>
      {back}
      <Text accessibilityRole="header" style={s.title}>
        {t('heading', { name: contact.name })}
      </Text>
      <Text style={s.small}>
        {t(`purpose.${thread.purpose}`)} · {t(`channel.${thread.channel}`)} ·{' '}
        {t(`status.${thread.status}`)}
        {step ? ` · v${step.latest.revision}` : ''}
      </Text>
      {existing && (
        <Box tone="warn">
          <Text style={s.warnText}>{t('existing')}</Text>
        </Box>
      )}

      {thread.replyHint && !hidden.reply && thread.allowedStatuses.includes('REPLIED') && (
        <Hint
          text={t('replyHint', {
            name: contact.name,
            date: format.dateTime(new Date(thread.replyHint.receivedAt), { dateStyle: 'medium' }),
            subject: thread.replyHint.subject,
          })}
          yes={t('hintYesReplied')}
          hide={t('hintHide')}
          busy={busy}
          onYes={() => {
            record('REPLIED', thread.replyHint?.receivedAt);
          }}
          onHide={() => {
            setHidden({ ...hidden, reply: true });
          }}
        />
      )}
      {thread.noResponseHint && !hidden.none && thread.allowedStatuses.includes('NO_RESPONSE') && (
        <Hint
          text={t('noResponseHint')}
          yes={t('hintYesNoResponse')}
          hide={t('hintHide')}
          busy={busy}
          onYes={() => {
            record('NO_RESPONSE');
          }}
          onHide={() => {
            setHidden({ ...hidden, none: true });
          }}
        />
      )}

      {steps.length > 1 && (
        <View style={s.row}>
          {steps.map((x) => (
            <TipButton
              key={x.step}
              label={x.step === 0 ? t('stepFirst') : t('stepFollowUp', { n: x.step })}
              tip={t('openTip')}
              tone={x.step === step?.step ? 'dark' : 'outline'}
              onPress={() => {
                setPicked(x.step);
              }}
            />
          ))}
        </View>
      )}
      {step && (
        <MessageEditor
          key={step.step}
          thread={thread}
          step={step.step}
          latest={step.latest}
          revisions={step.revisions}
          contact={contact}
        />
      )}
      {step && thread.channel === 'EMAIL' && outreachStepOpen(thread, step.step, step.latest) && (
        <GmailSendBox threadId={thread.id} contact={contact} message={step.latest} />
      )}

      <View style={s.card}>
        <Text accessibilityRole="header" style={s.section}>
          {t('record').toUpperCase()}
        </Text>
        <View style={s.row}>
          {thread.allowedActions.includes('START_FOLLOW_UP') &&
            !steps.some((x) => x.step === nextStep) && (
              <TipButton
                label={t('writeFollowUp', { n: nextStep })}
                lead={Pencil}
                tip={t('writeFollowUpTip')}
                tone="dark"
                disabled={busy}
                onPress={() => {
                  followUp.mutate(undefined, {
                    onSuccess: (message) => {
                      setPicked(message.step);
                    },
                  });
                }}
              />
            )}
          {buttons.map((status) => {
            const moves = status === 'SENT' || status === 'FOLLOW_UP_SENT';
            const label =
              status === 'FOLLOW_UP_SENT' ? t('followUpSent', { n: nextStep }) : t(key(status));
            const tip = status === 'FOLLOW_UP_SENT' ? t('followUpSentTip') : t(`${key(status)}Tip`);
            return (
              <TipButton
                key={status}
                label={label}
                lead={moves || status === 'REPLIED' ? Check : undefined}
                tip={tip}
                tone={moves ? 'dark' : 'outline'}
                disabled={busy}
                onPress={() => {
                  record(status);
                }}
              />
            );
          })}
          {thread.allowedActions.includes('UNDO') && (
            <TipButton
              label={`↶ ${t('undo')}`}
              tip={t('undoTip')}
              disabled={busy}
              onPress={() => {
                undo.mutate();
              }}
            />
          )}
        </View>
        {thread.allowedActions.includes('SET_FOLLOW_UP') && <FollowUpPresets thread={thread} />}
        {error && <PeopleError error={error} />}
      </View>

      <GmailSendHistory threadId={thread.id} />
      <Timeline thread={thread} />

      {asking ? (
        <Confirm
          question={t('deleteConfirm')}
          yes={t('delete')}
          cancel={t('deleteNo')}
          busy={remove.isPending}
          onYes={() => {
            remove.mutate(thread.id, { onSuccess: onBack });
          }}
          onCancel={() => {
            setAsking(false);
          }}
        />
      ) : (
        <TipButton
          label={t('delete')}
          tip={t('deleteTip')}
          tone="danger"
          onPress={() => {
            setAsking(true);
          }}
        />
      )}
      <Text style={s.small}>{t('neverSends')}</Text>
    </View>
  );
}
