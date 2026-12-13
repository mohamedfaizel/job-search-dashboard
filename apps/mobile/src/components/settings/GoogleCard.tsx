import {
  useDisconnectGmail,
  useDisconnectGoogleCalendar,
  useGmailStatus,
  useGoogleCalendar,
  useGoogleConnectUrl,
} from '@jobsearch/data';
import { CalendarDays, Mail, X } from 'lucide-react-native';
import { Linking, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { TipButton } from '../people/ui';

/**
 * Opens Google's sign-in in the browser. Google sends you back to this app, where the Google
 * screen (app/google.tsx) finishes it.
 */
function useConnect() {
  const url = useGoogleConnectUrl();
  return {
    ...url,
    start: (calendar: boolean) => {
      url.mutate(calendar, {
        onSuccess: (link) => {
          if (link) void Linking.openURL(link);
        },
      });
    },
  };
}

/** Settings > Gmail and Calendar: connect, see and remove your Google accounts. */
export function GoogleCard() {
  const t = useTranslations('Google');
  const errorText = useErrorText();
  const gmail = useGmailStatus();
  const calendar = useGoogleCalendar();
  const connect = useConnect();
  const disconnect = useDisconnectGmail();
  const disconnectCalendar = useDisconnectGoogleCalendar();
  if (!gmail.data || !calendar.data) {
    return (
      <Card title={t('title')}>
        <TabState error={gmail.error ?? calendar.error} loadingLabel={t('loading')} />
      </Card>
    );
  }
  if (!gmail.data.configured) {
    return (
      <Card title={t('title')}>
        <Text style={s.muted}>{t('notConfigured')}</Text>
      </Card>
    );
  }
  const error = connect.error ?? disconnect.error ?? disconnectCalendar.error;
  return (
    <Card title={t('title')}>
      <Text style={s.label}>{t('gmail')}</Text>
      <Text style={s.muted}>{t('gmailIntro')}</Text>
      {gmail.data.accounts.map((account) => (
        <View key={account.id} style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.text}>{account.email}</Text>
            {account.lastError && <Text style={s.error}>{account.lastError}</Text>}
          </View>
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
      <View style={s.row}>
        <TipButton
          label={gmail.data.accounts.length ? t('connectMore') : t('connect')}
          tip={t('connectTip')}
          lead={Mail}
          disabled={connect.isPending}
          onPress={() => {
            connect.start(false);
          }}
        />
      </View>

      <Text style={s.label}>{t('calendar')}</Text>
      <Text style={s.muted}>{t('calendarIntro')}</Text>
      {calendar.data.email ? (
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.text}>{calendar.data.email}</Text>
            {calendar.data.lastError && <Text style={s.error}>{calendar.data.lastError}</Text>}
          </View>
          <TipButton
            label={t('removeCalendar')}
            tip={t('removeCalendar')}
            icon={X}
            tone="no"
            disabled={disconnectCalendar.isPending}
            onPress={() => {
              disconnectCalendar.mutate();
            }}
          />
        </View>
      ) : (
        <View style={s.row}>
          <TipButton
            label={t('connectCalendar')}
            tip={t('connectCalendarTip')}
            lead={CalendarDays}
            disabled={connect.isPending}
            onPress={() => {
              connect.start(true);
            }}
          />
        </View>
      )}
      <ErrorLine text={error && errorText(error)} />
    </Card>
  );
}
