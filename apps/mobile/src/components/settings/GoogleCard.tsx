import {
  useDisconnectGmail,
  useDisconnectGoogleCalendar,
  useGmailStatus,
  useGoogleCalendar,
  useGoogleConnectUrl,
  useStopGmailDrafts,
} from '@jobsearch/data';
import { CalendarDays, FilePen, Mail, X } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { TipButton } from '../ui/TipButton';
import { GoogleExplainer } from './GoogleExplainer';

/**
 * Opens Google's sign-in in the browser. Google sends you back to this app, where the Google
 * screen (app/google.tsx) finishes it.
 */
function useConnect() {
  const url = useGoogleConnectUrl();
  return {
    ...url,
    start: (what: boolean | 'drafts') => {
      url.mutate(what, {
        onSuccess: (link) => {
          if (link) void Linking.openURL(link);
        },
      });
    },
  };
}

/**
 * Settings > Google: connect, see and remove your Google accounts. Calendar sits on the account
 * row (one calendar per user), not in a section of its own: the one "Continue with Google"
 * already asks for it.
 */
export function GoogleCard() {
  const t = useTranslations('Google');
  const errorText = useErrorText();
  const gmail = useGmailStatus();
  const calendar = useGoogleCalendar();
  const connect = useConnect();
  const disconnect = useDisconnectGmail();
  const disconnectCalendar = useDisconnectGoogleCalendar();
  const stopDrafts = useStopGmailDrafts();
  // "Connect" first shows what each permission is for, then goes to Google.
  const [explain, setExplain] = useState(false);
  if (!gmail.data || !calendar.data) {
    return (
      <Card title={t('title')} guide="google">
        <TabState error={gmail.error ?? calendar.error} loadingLabel={t('loading')} />
      </Card>
    );
  }
  if (!gmail.data.configured) {
    return (
      <Card title={t('title')} guide="google">
        <Text style={s.muted}>{t('notConfigured')}</Text>
      </Card>
    );
  }
  const error = connect.error ?? disconnect.error ?? disconnectCalendar.error ?? stopDrafts.error;
  const cal = calendar.data;
  // The calendar's address has no Gmail row: it gets its own row in the same card.
  const calendarOnly =
    cal.email && !gmail.data.accounts.some((account) => account.email === cal.email)
      ? cal.email
      : null;
  /** Calendar on one row: the gold chip and ✕ where it is on, "Add Calendar" while it is off. */
  const calendarRow = (email: string) =>
    cal.email === email ? (
      <View style={st.calendar}>
        <View style={st.chip} accessibilityLabel={t('calendarOn')}>
          <CalendarDays size={14} color={colors.gold} />
          <Text style={st.chipText}>{t('calendarChip')}</Text>
        </View>
        <TipButton
          label={t('removeCalendar')}
          tip={t('removeCalendarTip')}
          icon={X}
          tone="no"
          disabled={disconnectCalendar.isPending}
          onPress={() => {
            disconnectCalendar.mutate();
          }}
        />
        {cal.lastError && <Text style={s.error}>{cal.lastError}</Text>}
      </View>
    ) : cal.email ? null : (
      <TipButton
        label={t('addCalendar')}
        tip={t('connectCalendarTip')}
        lead={CalendarDays}
        disabled={connect.isPending}
        onPress={() => {
          connect.start(true);
        }}
      />
    );
  return (
    <Card title={t('title')} guide="google">
      <Text style={s.label}>{t('gmail')}</Text>
      <Text style={s.muted}>{t('gmailIntro')}</Text>
      {gmail.data.accounts.map((account) => (
        <View key={account.id} style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.text}>{account.email}</Text>
            {account.lastError && <Text style={s.error}>{account.lastError}</Text>}
            {account.draftGrantedAt && <Text style={s.muted}>{t('draftsOn')}</Text>}
          </View>
          {account.draftGrantedAt ? (
            <TipButton
              label={t('stopDrafts', { email: account.email })}
              tip={t('stopDrafts', { email: account.email })}
              icon={FilePen}
              tone="no"
              disabled={stopDrafts.isPending}
              onPress={() => {
                stopDrafts.mutate(account.id);
              }}
            />
          ) : (
            <TipButton
              label={t('allowDrafts')}
              tip={t('allowDraftsTip')}
              lead={FilePen}
              disabled={connect.isPending}
              onPress={() => {
                connect.start('drafts');
              }}
            />
          )}
          {calendarRow(account.email)}
          <TipButton
            label={t('remove', { email: account.email })}
            tip={t('remove', { email: account.email })}
            icon={X}
            tone="no"
            disabled={disconnect.isPending}
            onPress={() => {
              disconnect.mutate(account.id);
            }}
          />
        </View>
      ))}
      {calendarOnly && (
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.text}>{calendarOnly}</Text>
            <Text style={s.muted}>{t('calendarOnly')}</Text>
          </View>
          {calendarRow(calendarOnly)}
        </View>
      )}
      {gmail.data.accounts.length === 0 || explain ? (
        <GoogleExplainer
          busy={connect.isPending}
          onContinue={() => {
            connect.start(false);
          }}
          onCancel={
            gmail.data.accounts.length > 0
              ? () => {
                  setExplain(false);
                }
              : undefined
          }
        />
      ) : (
        <View style={s.row}>
          <TipButton
            label={t('connectMore')}
            tip={t('connectTip')}
            lead={Mail}
            onPress={() => {
              setExplain(true);
            }}
          />
        </View>
      )}

      <ErrorLine text={error && errorText(error)} />
    </Card>
  );
}

const st = StyleSheet.create({
  calendar: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.black,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  chipText: { color: colors.gold, fontSize: 12, fontWeight: '600' },
});
