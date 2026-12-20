import type {
  GmailSendStatus,
  JobContact,
  OutreachMessage,
  OutreachSendAttempt,
} from '@jobsearch/data';
import {
  useApproveOutreachSend,
  useGmailSending,
  useGmailStatus,
  useOutreachSendAttempts,
  useResolveOutreachSend,
} from '@jobsearch/data';
import { Check, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { Icon } from '../Icon';
import { peopleStyles as s, TipButton } from '../ui/TipButton';
import { PeopleError } from './PeopleError';

const BADGE: Record<GmailSendStatus, { bg: string; fg: string }> = {
  QUEUED: { bg: '#F1F5F9', fg: colors.text },
  SENDING: { bg: '#FEF3C7', fg: '#78350F' },
  SENT: { bg: colors.black, fg: colors.gold },
  UNKNOWN: { bg: '#F59E0B', fg: colors.black },
  FAILED: { bg: colors.redBg, fg: '#7F1D1D' },
};
const FAILURES = [
  'GMAIL_SEND_OFF',
  'GMAIL_SEND_NOT_ALLOWED',
  'GMAIL_SEND_REVOKED',
  'GMAIL_REFUSED',
  'SEND_APPROVAL_OLD',
  'SEND_ADDRESS_CHANGED',
  'SEND_TEXT_CHANGED',
  'SEND_DAILY_LIMIT',
  'SEND_GAVE_UP',
  'CONTACT_BLOCKED',
];

/**
 * Send with Gmail on the phone (same rules as the website): the saved version, "I checked this
 * message", tick Send or X Cancel. A phone has no hover, so a greyed Send says why underneath.
 */
export function GmailSendBox({
  threadId,
  contact,
  message,
}: {
  threadId: number;
  contact: JobContact;
  message: OutreachMessage;
}) {
  const t = useTranslations('People.send');
  const sending = useGmailSending(Boolean(contact.email));
  const on = sending.data?.enabled === true;
  const attempts = useOutreachSendAttempts(threadId, on);
  const accounts = (useGmailStatus().data?.accounts ?? []).filter((a) => a.sendGrantedAt);
  const approve = useApproveOutreachSend(threadId);
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState(false);
  if (!contact.email || !sending.data || !on) return null;
  if ((attempts.data ?? []).some((a) => a.messageId === message.id && a.status !== 'FAILED')) {
    return null;
  }
  const { leftToday, dailyLimit } = sending.data;
  const today = t('today', { sent: dailyLimit - leftToday, limit: dailyLimit });

  if (!open) {
    return (
      <TipButton
        label={t('open')}
        lead={Check}
        tip={t('openTip')}
        tone="dark"
        onPress={() => {
          setOpen(true);
        }}
      />
    );
  }
  const from = accounts[0];
  const reason = leftToday <= 0 ? t('fullTip') : !checked ? t('checkFirst') : null;
  const text = message.sourceLine ? `${message.body}\n\n${message.sourceLine}` : message.body;
  return (
    <View style={[s.card, styles.box]} accessibilityLabel={t('title')}>
      <View style={s.row}>
        <Text accessibilityRole="header" style={[s.name, s.grow]}>
          {t('title')}
        </Text>
        <Text style={styles.today}>{today}</Text>
      </View>
      {from ? (
        <>
          <Text style={s.small}>
            {t('to')}: {contact.email}
            {'\n'}
            {t('from')}: {from.email}
          </Text>
          <Text style={[s.text, s.bold]}>{message.subject}</Text>
          <Text style={[s.text, styles.body]}>{text}</Text>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            onPress={() => {
              setChecked(!checked);
            }}
            style={styles.check}
          >
            <View style={[styles.tick, checked && styles.ticked]}>
              {checked && <Icon icon={Check} size="xs" color={colors.gold} />}
            </View>
            <Text style={s.text}>{t('checked')}</Text>
          </Pressable>
        </>
      ) : (
        <Text style={s.text}>{t('noAddress')}</Text>
      )}
      <View style={s.row}>
        <TipButton
          label={t('cancel')}
          tip={t('cancelTip')}
          tone="no"
          icon={X}
          onPress={() => {
            setOpen(false);
          }}
        />
        {from && (
          <TipButton
            label={t('send')}
            tip={t('sendTip')}
            tone="yes"
            icon={Check}
            disabled={reason !== null || approve.isPending}
            onPress={() => {
              approve.mutate(
                { messageId: message.id, accountId: from.id },
                {
                  onSuccess: () => {
                    setOpen(false);
                  },
                },
              );
            }}
          />
        )}
      </View>
      {from && reason && <Text style={s.small}>{reason}</Text>}
      {approve.isError && <PeopleError error={approve.error} />}
    </View>
  );
}

function AttemptRow({ attempt }: { attempt: OutreachSendAttempt }) {
  const t = useTranslations('People.send');
  const format = useFormatter();
  const resolve = useResolveOutreachSend(attempt.threadId);
  const badge = BADGE[attempt.status];
  const failure =
    attempt.errorCode && FAILURES.includes(attempt.errorCode) ? attempt.errorCode : 'OTHER';
  const line =
    attempt.status === 'SENT'
      ? attempt.sentAt
        ? t('line.SENT', {
            date: format.dateTime(new Date(attempt.sentAt), { dateStyle: 'medium' }),
            to: attempt.toAddress,
          })
        : t('line.SENT_UNDATED', { to: attempt.toAddress })
      : attempt.status === 'FAILED'
        ? t(`failed.${failure}`)
        : t(`line.${attempt.status}`, { to: attempt.toAddress });
  return (
    <View style={[styles.row, attempt.status === 'UNKNOWN' && styles.unknown]}>
      <View style={s.row}>
        <Text style={[s.small, s.grow]}>{line}</Text>
        <Text style={[styles.badge, { backgroundColor: badge.bg, color: badge.fg }]}>
          {t(`status.${attempt.status}`)}
        </Text>
      </View>
      {attempt.status === 'UNKNOWN' && (
        <View style={s.row}>
          <TipButton
            label={t('wasSent')}
            tip={t('wasSentTip')}
            tone="dark"
            disabled={resolve.isPending}
            onPress={() => {
              resolve.mutate({ attemptId: attempt.id, action: 'WAS_SENT' });
            }}
          />
          <TipButton
            label={t('sendAgain')}
            tip={t('sendAgainTip')}
            disabled={resolve.isPending}
            onPress={() => {
              resolve.mutate({ attemptId: attempt.id, action: 'SEND_AGAIN' });
            }}
          />
        </View>
      )}
      {resolve.isError && <PeopleError error={resolve.error} />}
    </View>
  );
}

/** Gmail sends of this thread, newest first. */
export function GmailSendHistory({ threadId }: { threadId: number }) {
  const t = useTranslations('People.send');
  const sending = useGmailSending();
  const attempts = useOutreachSendAttempts(threadId, sending.data?.enabled === true);
  const list = attempts.data ?? [];
  if (list.length === 0) return null;
  return (
    <View style={[s.card, { gap: 8 }]}>
      <Text accessibilityRole="header" style={s.section}>
        {t('history').toUpperCase()}
      </Text>
      {list.map((attempt) => (
        <AttemptRow key={attempt.id} attempt={attempt} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 2, borderColor: colors.black },
  today: {
    backgroundColor: colors.black,
    color: colors.gold,
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    overflow: 'hidden',
  },
  body: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 10 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  tick: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticked: { backgroundColor: colors.black },
  row: { gap: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 10 },
  unknown: { borderWidth: 2, borderColor: '#F59E0B' },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    overflow: 'hidden',
  },
});
