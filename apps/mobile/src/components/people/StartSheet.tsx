import type { JobContact, OutreachChannel, OutreachPurpose } from '@jobsearch/data';
import {
  daysSince,
  firstOutreachChannel,
  firstOutreachPurpose,
  OUTREACH_CHANNELS,
  OUTREACH_PURPOSE_CHANNELS,
  OUTREACH_PURPOSES,
  OUTREACH_RELATION_MAX,
  useStartOutreach,
} from '@jobsearch/data';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { Tip } from '../ui/Tip';
import { Box, peopleStyles as s, TipButton } from '../ui/TipButton';
import { Sheet } from './OutreachParts';
import { PeopleError } from './PeopleError';

/** One choice in the sheet: a round mark, a label, and why it is greyed when it is. */
function Choice({
  label,
  hint,
  checked,
  disabled = false,
  onPress,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Tip text={hint}>
      <Pressable
        accessibilityRole="radio"
        accessibilityLabel={label}
        accessibilityState={{ checked, disabled }}
        disabled={disabled}
        onPress={onPress}
        style={[styles.choice, checked && styles.picked, disabled && styles.off]}
      >
        <Text style={[s.text, s.bold]}>
          {checked ? '◉ ' : '○ '}
          {label}
        </Text>
        <Text style={s.small}>{hint}</Text>
      </Pressable>
    </Tip>
  );
}

/**
 * Starting a message on the phone: the kind and the channel in a sheet, and for a referral your
 * own line on how you know them (D8). Starting the same kind again opens the one you have.
 */
export function StartSheet({
  jobId,
  contact,
  open,
  onClose,
  onStarted,
}: {
  jobId: string;
  contact: JobContact;
  open: boolean;
  onClose: () => void;
  onStarted: (threadId: number, existing: boolean) => void;
}) {
  const t = useTranslations('People.outreach');
  const start = useStartOutreach();
  const hasEmail = contact.email !== null;
  const initial = firstOutreachPurpose(contact);
  const [purpose, setPurpose] = useState<OutreachPurpose>(initial);
  const [channel, setChannel] = useState<OutreachChannel>(firstOutreachChannel(initial, hasEmail));
  const [relation, setRelation] = useState('');
  const needsRelation = purpose === 'REFERRAL_REQUEST';
  // A soft warning when you wrote to them about another job lately (W6): never a block.
  const recent = contact.wroteRecently;
  const [writeAnyway, setWriteAnyway] = useState(false);
  const warned = recent !== null && !writeAnyway;
  const canStart = !warned && (!needsRelation || relation.trim().length > 0);

  return (
    <Sheet
      open={open}
      title={t('startHeading', { name: contact.name })}
      closeLabel={t('close')}
      onClose={onClose}
    >
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 8 }}>
        {recent && warned && (
          <Box tone="warn">
            <Text style={s.warnText}>
              {t('wroteRecently', {
                name: contact.name,
                days: daysSince(recent.sentAt),
                job: recent.jobTitle,
              })}
            </Text>
            <TipButton
              label={t('writeAnyway')}
              tip={t('writeAnywayTip')}
              onPress={() => {
                setWriteAnyway(true);
              }}
            />
          </Box>
        )}
        <Text style={s.small}>{t('kindSheet')}</Text>
        <Text style={s.section}>{t('kind').toUpperCase()}</Text>
        {OUTREACH_PURPOSES.map((id) => (
          <Choice
            key={id}
            label={t(`purpose.${id}`)}
            hint={t(`purposeTip.${id}`)}
            checked={purpose === id}
            onPress={() => {
              setPurpose(id);
              if (!OUTREACH_PURPOSE_CHANNELS[id].includes(channel)) {
                setChannel(firstOutreachChannel(id, hasEmail));
              }
            }}
          />
        ))}
        {needsRelation && (
          <View style={{ gap: 4 }}>
            <Text style={[s.text, s.bold]}>{t('relationLabel', { name: contact.name })}</Text>
            <Text style={s.small}>{t('relationHint')}</Text>
            <TextInput
              accessibilityLabel={t('relationLabel', { name: contact.name })}
              value={relation}
              maxLength={OUTREACH_RELATION_MAX}
              multiline
              onChangeText={setRelation}
              style={[s.input, { minHeight: 64, paddingVertical: 8 }]}
            />
            <Text style={s.small}>
              {t('chars', { count: relation.length, max: OUTREACH_RELATION_MAX })}
            </Text>
          </View>
        )}
        <Text style={s.section}>{t('channelLabel').toUpperCase()}</Text>
        {OUTREACH_CHANNELS.map((id) => {
          const fits = OUTREACH_PURPOSE_CHANNELS[purpose].includes(id);
          const noEmail = id === 'EMAIL' && !hasEmail;
          const why = !fits
            ? t('notForKindTip')
            : noEmail
              ? t('noEmailTip')
              : t(`channelTip.${id}`);
          return (
            <Choice
              key={id}
              label={t(`channel.${id}`)}
              hint={why}
              checked={channel === id}
              disabled={!fits || noEmail}
              onPress={() => {
                setChannel(id);
              }}
            />
          );
        })}
        {start.isError && <PeopleError error={start.error} />}
        <TipButton
          label={t('start')}
          tip={t('startTip')}
          tone="dark"
          disabled={!canStart || start.isPending}
          onPress={() => {
            start.mutate(
              {
                jobId,
                contactId: contact.id,
                purpose,
                channel,
                relationNote: needsRelation ? relation.trim() : undefined,
              },
              {
                onSuccess: (res) => {
                  onStarted(res.thread.id, res.existing);
                },
              },
            );
          }}
        />
        <Text style={s.small}>{t('neverSends')}</Text>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  choice: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 10,
    gap: 2,
    minHeight: 44,
  },
  picked: { borderColor: colors.gold, backgroundColor: colors.orangeBg },
  off: { opacity: 0.5 },
});
