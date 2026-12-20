import type { AdminUser } from '@jobsearch/data';
import { useAdminUsers, useMe, useSetUserDisabled, useSetUserRole } from '@jobsearch/data';
import { Power, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { OpenOnWeb } from '../ui/OpenOnWeb';
import { TipButton } from '../ui/TipButton';

/** One account: name, email, role and numbers, with Make admin and Switch off. */
function UserRow({ user, self }: { user: AdminUser; self: boolean }) {
  const t = useTranslations('AdminPanels.users');
  const format = useFormatter();
  const errorText = useErrorText();
  const role = useSetUserRole();
  const disabled = useSetUserDisabled();
  const admin = user.role === 'ADMIN';
  const busy = role.isPending || disabled.isPending;
  const error = role.error ?? disabled.error;
  return (
    <View style={{ gap: 4, paddingVertical: 6 }}>
      <Text style={s.text}>
        {user.name}
        {self ? ` (${t('you')})` : ''}
      </Text>
      <Text style={s.muted}>{user.email}</Text>
      <Text style={s.muted}>
        {[
          admin ? t('roleAdmin') : t('roleUser'),
          user.disabled ? t('disabled') : null,
          user.hasJobKey ? t('hasKey') : t('noKey'),
          t('importsShort', { count: user.importsThisMonth }),
          format.dateTime(new Date(user.joinedAt), { dateStyle: 'medium' }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {!self && (
        <View style={s.row}>
          <TipButton
            label={admin ? t('removeAdmin') : t('makeAdmin')}
            tip={admin ? t('removeAdmin') : t('makeAdmin')}
            lead={ShieldCheck}
            disabled={busy}
            onPress={() => {
              role.mutate({ userId: user.id, role: admin ? 'USER' : 'ADMIN' });
            }}
          />
          <TipButton
            label={user.disabled ? t('enable') : t('disable')}
            tip={user.disabled ? t('enable') : t('disable')}
            lead={Power}
            tone={user.disabled ? 'outline' : 'danger'}
            disabled={busy}
            onPress={() => {
              disabled.mutate({ userId: user.id, disabled: !user.disabled });
            }}
          />
        </View>
      )}
      <ErrorLine text={error && errorText(error)} />
    </View>
  );
}

/**
 * Admin › Users: find an account by name or email, make it admin or switch it off. Deleting an
 * account (you type its email again) stays on the website.
 */
export function UsersPanel() {
  const t = useTranslations('AdminPanels.users');
  const users = useAdminUsers();
  const me = useMe().data;
  const [find, setFind] = useState('');
  if (!users.data) return <TabState error={users.error} loadingLabel={t('loading')} />;
  const words = find.trim().toLowerCase();
  const shown = users.data.filter(
    (u) => !words || u.name.toLowerCase().includes(words) || u.email.toLowerCase().includes(words),
  );
  return (
    <Card title={t('heading', { count: users.data.length })}>
      <TextInput
        accessibilityLabel={t('search')}
        placeholder={t('searchPlaceholder')}
        placeholderTextColor={colors.muted}
        value={find}
        onChangeText={setFind}
        autoCapitalize="none"
        style={s.input}
      />
      {shown.length === 0 && <Text style={s.muted}>{t('empty')}</Text>}
      {shown.map((user) => (
        <UserRow key={user.id} user={user} self={user.id === me?.id} />
      ))}
      <OpenOnWeb path="/admin?tab=users" />
    </Card>
  );
}
