import type { SignupMode } from '@jobsearch/data';
import {
  useAppSettings,
  useCancelInvite,
  useCreateInvite,
  useInvites,
  useUpdateAppSettings,
} from '@jobsearch/data';
import { Plus, Share2, X } from 'lucide-react-native';
import { Share, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { WEB_URL } from '../../lib/api';
import { useErrorText } from '../../lib/useErrorText';
import { ChoiceChips } from '../ChoiceChips';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { TipButton } from '../ui/TipButton';

const MODES: readonly SignupMode[] = ['OPEN', 'INVITE', 'CLOSED'];

/** An invite link, as the website makes it. */
export const inviteLink = (token: string) => `${WEB_URL}/signup?invite=${token}`;

/** Invite links: share one, cancel one, or make a new one (7 days, once). */
function Invites() {
  const t = useTranslations('AdminPanels.access');
  const errorText = useErrorText();
  const invites = useInvites();
  const create = useCreateInvite();
  const cancel = useCancelInvite();
  const error = create.error ?? cancel.error;
  return (
    <Card title={t('invitesHeading')}>
      {!invites.data && <TabState error={invites.error} loadingLabel={t('loading')} />}
      {invites.data?.length === 0 && <Text style={s.muted}>{t('none')}</Text>}
      {invites.data?.map((invite) => (
        <View key={invite.id} style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.text}>…{invite.token.slice(-6)}</Text>
            <Text style={s.muted}>
              {invite.state === 'EXPIRED'
                ? t('expired')
                : invite.maxUses === null
                  ? t('usedAny', { uses: invite.uses })
                  : t('usedOf', { uses: invite.uses, max: invite.maxUses })}
            </Text>
          </View>
          <TipButton
            label={t('copyFor', { code: invite.token.slice(-6) })}
            tip={t('copy')}
            icon={Share2}
            onPress={() => {
              void Share.share({ message: inviteLink(invite.token) });
            }}
          />
          <TipButton
            label={t('cancelFor', { code: invite.token.slice(-6) })}
            tip={t('cancel')}
            icon={X}
            tone="no"
            disabled={cancel.isPending}
            onPress={() => {
              cancel.mutate(invite.id);
            }}
          />
        </View>
      ))}
      <TipButton
        label={create.isPending ? t('making') : t('newInvite')}
        tip={t('note')}
        lead={Plus}
        tone="dark"
        disabled={create.isPending}
        onPress={() => {
          create.mutate({ expiresInDays: 7, maxUses: 1 });
        }}
      />
      <ErrorLine text={error && errorText(error)} />
    </Card>
  );
}

/** Admin › Sign-up & access: who can make an account, and invite links. */
export function AccessPanel() {
  const t = useTranslations('AdminPanels.access');
  const errorText = useErrorText();
  const settings = useAppSettings();
  const update = useUpdateAppSettings();
  if (!settings.data) return <TabState error={settings.error} loadingLabel={t('loading')} />;
  const mode = update.isPending
    ? (update.variables.signupMode ?? settings.data.signupMode)
    : settings.data.signupMode;
  return (
    <>
      <Card title={t('modeHeading')}>
        <ChoiceChips
          options={MODES}
          value={mode}
          label={(m) => t(`mode.${m}`)}
          hint={(m) => t(`modeHint.${m}`)}
          disabled={update.isPending}
          onPick={(signupMode) => {
            update.mutate({ signupMode });
          }}
        />
        <Text style={s.muted}>{t(`modeHint.${mode}`)}</Text>
        <ErrorLine text={update.isError && errorText(update.error)} />
      </Card>
      <Invites />
    </>
  );
}
