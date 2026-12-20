import type { JobContact } from '@jobsearch/data';
import { useRemoveContact } from '@jobsearch/data';
import { Check, ChevronDown, ExternalLink, TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { IconText } from '../Icon';
import { Tip } from '../ui/Tip';
import { Confirm, peopleStyles as s, TipButton } from '../ui/TipButton';
import { ReasonText, RoleSheet } from './OutreachParts';
import { BackLink, PeopleError } from './PeopleError';

/**
 * One person in full: the three signs, the email state, every proof with its page and date, how
 * long it is kept, and "Do not contact" / "Delete now" with a tick and X to confirm.
 */
export function ContactView({
  jobId,
  contact,
  outreachOn,
  onBack,
}: {
  jobId: string;
  contact: JobContact;
  outreachOn: boolean;
  onBack: () => void;
}) {
  const t = useTranslations('People');
  const [roleOpen, setRoleOpen] = useState(false);
  const format = useFormatter();
  const remove = useRemoveContact();
  const [asking, setAsking] = useState<'block' | 'delete' | null>(null);
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium' });
  const check = contact.emailChecks[0];
  const days = contact.freshnessDays;

  return (
    <View style={s.page}>
      <BackLink label={t('back')} onPress={onBack} />
      <View style={s.card}>
        <Text accessibilityRole="header" style={s.title}>
          {contact.name}
        </Text>
        {contact.title && <Text style={s.text}>{contact.title}</Text>}
        <Text style={s.small}>
          {t('signs.role')}: {t(`signs.roleLevel.${contact.roleRelevance}`)}
        </Text>
        <Text style={s.small}>
          {t('signs.evidence')}: {t(`signs.evidenceLevel.${contact.evidenceConfidence}`)}
        </Text>
        <Text style={s.small}>
          {t('signs.fresh')}: {t(`signs.freshLevel.${contact.freshness}`, { count: days })}
        </Text>
        <Text style={s.text}>
          {contact.email ?? t('noEmail')}
          {contact.email && check ? ` · ${t(`email.${check.state}`)}` : ''}
        </Text>
        {outreachOn && <ReasonText contact={contact} />}
        {outreachOn && contact.roleKind !== 'LEGAL' && (
          <View style={s.row}>
            <Text style={[s.small, s.grow]}>
              {t(`team.${contact.teamMatch}`)}
              {contact.roleKindByUser ? ` · ${t(`role.${contact.roleKindByUser}`)}` : ''}
            </Text>
            <TipButton
              label={t('role.button')}
              lead={ChevronDown}
              tip={t('role.sheetTip')}
              onPress={() => {
                setRoleOpen(true);
              }}
            />
          </View>
        )}
        {contact.otherJobs > 0 && (
          <Text style={s.small}>{t('otherJobs', { count: contact.otherJobs })}</Text>
        )}
      </View>

      {roleOpen && (
        <RoleSheet
          jobId={jobId}
          contact={contact}
          open
          onClose={() => {
            setRoleOpen(false);
          }}
        />
      )}
      <Text accessibilityRole="header" style={s.section}>
        {t('proof').toUpperCase()} · {contact.evidence.length}
      </Text>
      {contact.evidence.map((proof) => (
        <View key={proof.id} style={s.card}>
          <Text style={[s.small, s.bold]}>
            {t(`source.${proof.source}`)} · {t('readOn', { date: date(proof.readAt) })}
            {proof.byAi ? ` · ${t('byAi')}` : ''}
          </Text>
          <Text selectable style={[s.text, { fontStyle: 'italic' }]}>
            “{proof.quote}”
          </Text>
          <IconText
            icon={proof.quoteMatched ? Check : TriangleAlert}
            color={proof.quoteMatched ? colors.green : colors.orange}
            style={[s.small, { color: proof.quoteMatched ? colors.green : colors.orange }]}
          >
            {proof.quoteMatched ? t('quoteOk') : t('quoteMissing')}
          </IconText>
          <Tip text={proof.url}>
            <Pressable
              accessibilityRole="link"
              onPress={() => {
                void Linking.openURL(proof.url);
              }}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <IconText icon={ExternalLink} after color={colors.black} style={s.link}>
                {t('openPage')}
              </IconText>
            </Pressable>
          </Tip>
        </View>
      ))}

      <View style={s.card}>
        <Text style={s.small}>
          {contact.keptUntil
            ? t('keptUntil', { date: date(contact.keptUntil) })
            : t('keptWhileApplying')}
        </Text>
        <Text style={s.small}>{t('inExport')}</Text>
        {asking ? (
          <Confirm
            question={asking === 'block' ? t('blockConfirm') : t('deleteConfirm')}
            yes={t('yes')}
            cancel={t('cancel')}
            busy={remove.isPending}
            onYes={() => {
              remove.mutate(
                { contactId: contact.id, block: asking === 'block' },
                { onSuccess: onBack },
              );
            }}
            onCancel={() => {
              setAsking(null);
            }}
          />
        ) : (
          <View style={s.row}>
            <TipButton
              label={t('block')}
              tip={t('blockTip')}
              tone="danger"
              onPress={() => {
                setAsking('block');
              }}
            />
            <TipButton
              label={t('delete')}
              tip={t('deleteTip')}
              tone="danger"
              onPress={() => {
                setAsking('delete');
              }}
            />
          </View>
        )}
        {remove.isError && <PeopleError error={remove.error} />}
      </View>
    </View>
  );
}
