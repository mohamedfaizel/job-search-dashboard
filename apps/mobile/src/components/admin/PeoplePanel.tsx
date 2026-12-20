import type { AppSettings, PeopleRollout } from '@jobsearch/data';
import {
  useAdminGmailSending,
  useAdminUsers,
  useAppSettings,
  useSetPeopleAllowed,
  useUpdateAppSettings,
} from '@jobsearch/data';
import { Text } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { ChoiceChips } from '../ChoiceChips';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { SwitchRow, Stat } from './parts';

const STEPS: readonly PeopleRollout[] = ['OFF', 'ADMINS', 'ALLOWLIST', 'EVERYONE'];

/** Steps locked until the server owner sets PEOPLE_EVERYONE_UNLOCKED, as on the website. */
const LOCKED: Record<'people' | 'outreach' | 'gmail', readonly PeopleRollout[]> = {
  people: ['EVERYONE'],
  outreach: ['ALLOWLIST', 'EVERYONE'],
  gmail: ['EVERYONE'],
};

/** Most accounts on the allowlist, as on the website. */
const ALLOWLIST_MAX = 10;

const ROWS = [
  ['people', 'peopleRollout', 'heading', 'peopleSub'],
  ['outreach', 'outreachRollout', 'outreachHeading', 'outreachSub'],
  ['gmail', 'gmailSendRollout', 'gmailHeading', 'gmailSub'],
] as const;

/** The ticked accounts: who may use People while "Admins and chosen accounts" is on. */
function Allowlist() {
  const t = useTranslations('AdminPanels.people');
  const errorText = useErrorText();
  const users = useAdminUsers();
  const allow = useSetPeopleAllowed();
  if (!users.data) return <TabState error={users.error} loadingLabel={t('loading')} />;
  const others = users.data.filter((u) => u.role !== 'ADMIN');
  const chosen = others.filter((u) => u.peopleAllowed).length;
  return (
    <Card title={t('allowlistHeading')}>
      <Text style={s.muted}>{t('count', { count: chosen, max: ALLOWLIST_MAX })}</Text>
      {others.length === 0 && <Text style={s.muted}>{t('noUsers')}</Text>}
      {others.map((user) => (
        <SwitchRow
          key={user.id}
          label={user.name}
          hint={user.email}
          value={user.peopleAllowed}
          disabled={allow.isPending || (!user.peopleAllowed && chosen >= ALLOWLIST_MAX)}
          onChange={(allowed) => {
            allow.mutate({ userId: user.id, allowed });
          }}
        />
      ))}
      <ErrorLine text={allow.isError && errorText(allow.error)} />
      <Text style={s.muted}>{t('privacy')}</Text>
    </Card>
  );
}

function Rollouts({ settings }: { settings: AppSettings }) {
  const t = useTranslations('AdminPanels.people');
  const errorText = useErrorText();
  const update = useUpdateAppSettings();
  const gmail = useAdminGmailSending();
  return (
    <>
      {ROWS.map(([row, key, heading, sub]) => {
        const locked = settings.peopleLocked ? LOCKED[row] : [];
        return (
          <Card key={row} title={t(heading)} guide="adminPeople">
            <Text style={s.muted}>{t(sub)}</Text>
            <ChoiceChips
              options={STEPS.filter((step) => !locked.includes(step))}
              value={settings[key]}
              label={(step) => t(`stepShort.${step}`)}
              hint={(step) => t(`stepTip.${step}`)}
              disabled={update.isPending}
              onPick={(step) => {
                update.mutate({ [key]: step });
              }}
            />
            {locked.length > 0 && <Text style={s.muted}>{t('lockedTip')}</Text>}
          </Card>
        );
      })}
      <ErrorLine text={update.isError && errorText(update.error)} />
      {gmail.data && (
        <Card title={t('gmailHeading')} guide="adminGmailSend">
          <Stat label={t('gmailAllowed')} value={gmail.data.usersAllowed} />
          <Stat label={t('gmailSentToday')} value={gmail.data.sentToday} />
          <Stat label={t('gmailUnknown')} value={gmail.data.unknown} />
          <Text style={s.muted}>{t('gmailPrivacy')}</Text>
        </Card>
      )}
    </>
  );
}

/** Admin › People: who can use People, Outreach and Gmail sending, and the chosen accounts. */
export function PeoplePanel() {
  const t = useTranslations('AdminPanels.people');
  const settings = useAppSettings();
  if (!settings.data) return <TabState error={settings.error} loadingLabel={t('loading')} />;
  return (
    <>
      <Rollouts settings={settings.data} />
      <Allowlist />
    </>
  );
}
