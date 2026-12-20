import {
  useClearBlockedContacts,
  useDeleteAllContacts,
  usePeopleEnabled,
  usePeopleSummary,
  useUnblockEmail,
} from '@jobsearch/data';
import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { IconText } from '../Icon';
import { Confirm, peopleStyles as s, TipButton } from '../ui/TipButton';
import { PeopleError } from './PeopleError';

function Count({ value, label }: { value: number; label: string }) {
  return (
    <View
      accessible
      accessibilityLabel={`${value} ${label}`}
      style={{
        flex: 1,
        backgroundColor: colors.page,
        borderRadius: 10,
        padding: 8,
        alignItems: 'center',
      }}
    >
      <Text style={[s.title, { fontSize: 18 }]}>{value}</Text>
      <Text style={s.small}>{label}</Text>
    </View>
  );
}

/**
 * Account › People data, like the website's card: what People keeps for you, your "do not
 * contact" list, and "Delete all". Shown while People is on for you, and after it was switched
 * off for as long as anything is kept, so you can always erase it.
 */
export function PeopleDataCard() {
  const t = useTranslations('People.account');
  const on = usePeopleEnabled().data === true;
  // The server answers even when People is off for you.
  const summary = usePeopleSummary();
  const unblock = useUnblockEmail();
  const clear = useClearBlockedContacts();
  const deleteAll = useDeleteAllContacts();
  const [email, setEmail] = useState('');
  const [asking, setAsking] = useState<'clear' | 'delete' | null>(null);
  const [done, setDone] = useState('');
  if (!summary.data || (!on && !summary.data.hasData)) return null;
  const { contacts, jobs, blocked } = summary.data;
  const close = () => {
    setAsking(null);
  };

  return (
    <View style={[s.card, { borderWidth: 1, borderColor: colors.gold }]}>
      <Text accessibilityRole="header" style={s.title}>
        {t('title')}
      </Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Count value={contacts} label={t('people')} />
        <Count value={jobs} label={t('jobs')} />
        <Count value={blocked} label={t('blockedShort')} />
      </View>
      <Text style={s.small}>{t('retention')}</Text>
      <Text style={s.small}>{t('blocked', { count: blocked })}</Text>

      <Text style={[s.text, s.bold]}>{t('unblockLabel')}</Text>
      <View style={s.row}>
        <TextInput
          accessibilityLabel={t('unblockLabel')}
          value={email}
          onChangeText={(next) => {
            setEmail(next);
            setDone('');
          }}
          placeholder="anna@acme.de"
          autoCapitalize="none"
          keyboardType="email-address"
          style={[s.input, s.grow]}
        />
        <TipButton
          label={t('unblock')}
          tip={t('unblockTip')}
          disabled={email.trim() === '' || unblock.isPending}
          onPress={() => {
            unblock.mutate(email.trim(), {
              onSuccess: (count) => {
                setDone(t('unblocked', { count }));
                if (count > 0) setEmail('');
              },
            });
          }}
        />
      </View>
      {blocked > 0 &&
        (asking === 'clear' ? (
          <Confirm
            question={t('clearConfirm', { count: blocked })}
            yes={t('yes')}
            cancel={t('cancel')}
            busy={clear.isPending}
            onYes={() => {
              clear.mutate(undefined, {
                onSuccess: () => {
                  setAsking(null);
                  setDone(t('cleared'));
                },
              });
            }}
            onCancel={close}
          />
        ) : (
          <TipButton
            label={t('clear')}
            tip={t('clearTip')}
            onPress={() => {
              setAsking('clear');
            }}
          />
        ))}
      {done !== '' && (
        <View accessibilityLiveRegion="polite">
          <IconText icon={Check} color={colors.green} style={[s.small, { color: colors.green }]}>
            {done}
          </IconText>
        </View>
      )}

      <View style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, gap: 8 }}>
        {asking === 'delete' ? (
          <Confirm
            question={t('deleteConfirm', { count: contacts })}
            yes={t('yes')}
            cancel={t('cancel')}
            busy={deleteAll.isPending}
            onYes={() => {
              deleteAll.mutate(undefined, {
                onSuccess: () => {
                  setAsking(null);
                  setDone(t('deleted'));
                },
              });
            }}
            onCancel={close}
          />
        ) : (
          <TipButton
            label={t('deleteAll')}
            tip={t('deleteAllTip')}
            tone="danger"
            disabled={contacts === 0}
            onPress={() => {
              setAsking('delete');
            }}
          />
        )}
      </View>
      {unblock.isError && <PeopleError error={unblock.error} />}
      {clear.isError && <PeopleError error={clear.error} />}
      {deleteAll.isError && <PeopleError error={deleteAll.error} />}
      <Text style={s.small}>{t('stays')}</Text>
    </View>
  );
}
