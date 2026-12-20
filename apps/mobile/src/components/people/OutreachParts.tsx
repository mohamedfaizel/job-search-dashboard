import type { ContactRoleKind, JobContact, OutreachThreadSummary } from '@jobsearch/data';
import { splitReasons, useSetContactRole } from '@jobsearch/data';
import { Check, RotateCcw, TriangleAlert } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { Icon, IconText } from '../Icon';
import { Tip } from '../ui/Tip';
import { peopleStyles as s, TipButton } from '../ui/TipButton';
import { PeopleError } from './PeopleError';

/** The roles you can give someone for one job. LEGAL is only ever read from an Impressum. */
const ROLES: ContactRoleKind[] = ['HIRING_LEAD', 'RECRUITER', 'HR', 'OTHER'];

/**
 * Why a person is suggested, in plain words made from the reason codes, and a warning when the
 * proof is old or could not be checked again. Nothing here is invented.
 */
export function ReasonText({ contact }: { contact: JobContact }) {
  const t = useTranslations('People');
  const { main, warning } = splitReasons(contact.reasons);
  return (
    <>
      {main && <Text style={s.small}>{t(`reason.${main.code}`, { days: main.days ?? 0 })}</Text>}
      {warning && (
        <IconText
          icon={TriangleAlert}
          color={colors.orange}
          style={[s.small, { color: colors.orange }]}
        >
          {t(`reason.${warning.code}`, { days: warning.days ?? 0 })}
        </IconText>
      )}
    </>
  );
}

/** The saved messages on a card: kind and status; a due follow-up is gold. */
export function ThreadChips({
  threads,
  onOpen,
}: {
  threads: OutreachThreadSummary[];
  onOpen: (threadId: number) => void;
}) {
  const t = useTranslations('People.outreach');
  if (!threads.length) return null;
  return (
    <View style={s.row}>
      {threads.map((thread) => {
        const due = thread.status === 'FOLLOW_UP_DUE';
        return (
          <Tip text={t('openTip')} key={thread.id}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onOpen(thread.id);
              }}
              style={[styles.chip, due && styles.due]}
            >
              <Text style={[styles.chipText, due && styles.dueText]}>
                {t(`purpose.${thread.purpose}`)} · {t(`status.${thread.status}`)}
              </Text>
            </Pressable>
          </Tip>
        );
      })}
    </View>
  );
}

/** A sheet from the bottom of the screen, the phone's version of the website's menus. */
export function Sheet({
  open,
  title,
  closeLabel,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
        onPress={onClose}
        style={styles.shade}
      />
      <View style={styles.sheet}>
        <Text accessibilityRole="header" style={s.title}>
          {title}
        </Text>
        {children}
      </View>
    </Modal>
  );
}

/** "Role": your correction of their role for this job only, or back to what the proof says. */
export function RoleSheet({
  jobId,
  contact,
  open,
  onClose,
}: {
  jobId: string;
  contact: JobContact;
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('People.role');
  const tm = useTranslations('People.outreach');
  const setRole = useSetContactRole(jobId);
  const current = contact.roleKindByUser ?? contact.roleKind;
  const choose = (roleKind: ContactRoleKind | null) => {
    setRole.mutate({ contactId: contact.id, roleKind }, { onSuccess: onClose });
  };
  return (
    <Sheet open={open} title={t('title')} closeLabel={tm('close')} onClose={onClose}>
      {ROLES.map((role) => (
        <Pressable
          key={role}
          accessibilityRole="radio"
          accessibilityState={{ checked: current === role, disabled: setRole.isPending }}
          disabled={setRole.isPending}
          onPress={() => {
            choose(role);
          }}
          style={styles.option}
        >
          <View style={styles.tick}>
            {current === role && <Icon icon={Check} size="sm" color={colors.text} />}
          </View>
          <Text style={s.text}>{t(role)}</Text>
        </Pressable>
      ))}
      {contact.roleKindByUser && (
        <TipButton
          label={t('reset')}
          lead={RotateCcw}
          tip={t('reset')}
          disabled={setRole.isPending}
          onPress={() => {
            choose(null);
          }}
        />
      )}
      {setRole.isError && <PeopleError error={setRole.error} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 32,
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 10,
  },
  chipText: { fontSize: 12, color: colors.text },
  due: { backgroundColor: colors.gold, borderColor: colors.gold },
  dueText: { color: colors.black, fontWeight: '700' },
  shade: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 16,
    gap: 8,
  },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  tick: { width: 18 },
});
