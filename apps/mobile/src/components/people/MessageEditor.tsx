import type { JobContact, OutreachMessage, OutreachThread, OutreachTone } from '@jobsearch/data';
import {
  linkedInNoteMax,
  outreachCopyText,
  outreachStepOpen,
  useImproveOutreach,
  useOutreachRevisions,
  useRegenerateOutreach,
  useSaveOutreachRevision,
} from '@jobsearch/data';
import * as Clipboard from 'expo-clipboard';
import { Check, ChevronDown, ChevronRight, Copy, Lock, RefreshCw, Save } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { IconText } from '../Icon';
import { Tip } from '../ui/Tip';
import { Box, peopleStyles as s, TipButton } from '../ui/TipButton';
import { PeopleError } from './PeopleError';

const TONES: (OutreachTone | undefined)[] = [undefined, 'SHORTER', 'WARMER', 'FORMAL'];

/** Saved versions of one step, newest first; "Use this one" puts an older one in the editor. */
function Versions({
  thread,
  step,
  count,
  onUse,
}: {
  thread: OutreachThread;
  step: number;
  count: number;
  onUse: ((message: OutreachMessage) => void) | null;
}) {
  const t = useTranslations('People.outreach');
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const revisions = useOutreachRevisions(thread.id, step, open);
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setOpen(!open);
        }}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <IconText icon={open ? ChevronDown : ChevronRight} color={colors.black} style={s.link}>
          {t('versions', { count })}
        </IconText>
      </Pressable>
      {open &&
        (revisions.data ?? []).map((message, i) => (
          <View key={message.id} style={[s.row, { borderTopWidth: 1, borderColor: colors.line }]}>
            <Text style={[s.small, s.grow]}>
              v{message.revision} · {t(`origin.${message.origin}`)} ·{' '}
              {format.dateTime(new Date(message.createdAt), { dateStyle: 'medium' })}
            </Text>
            {i > 0 && onUse && (
              <TipButton
                label={t('useVersion')}
                tip={t('useVersionTip')}
                onPress={() => {
                  onUse(message);
                }}
              />
            )}
          </View>
        ))}
    </View>
  );
}

/**
 * The text of one step on the phone: subject (not on LinkedIn), message, the locked line on where
 * their details came from, what the fact check removed, and Copy / Save / Improve.
 */
export function MessageEditor({
  thread,
  step,
  latest,
  revisions,
  contact,
}: {
  thread: OutreachThread;
  step: number;
  latest: OutreachMessage;
  revisions: number;
  contact: JobContact;
}) {
  const t = useTranslations('People.outreach');
  const save = useSaveOutreachRevision(thread.id);
  const regenerate = useRegenerateOutreach(thread.id);
  const improve = useImproveOutreach(thread.id);
  // Your unsaved text for this version; it resets when a new version comes from the server.
  const [draft, setDraft] = useState<{ base: number; subject: string; body: string } | null>(null);
  const [aiLeft, setAiLeft] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const text = draft?.base === latest.id ? draft : { subject: latest.subject, body: latest.body };
  const dirty = text.subject !== latest.subject || text.body !== latest.body;
  const open = outreachStepOpen(thread, step, latest);
  const linkedIn = thread.channel === 'LINKEDIN';
  const max = linkedInNoteMax(thread, step, latest.sourceLine);
  const busy = save.isPending || regenerate.isPending || improve.isPending;
  const error = save.error ?? regenerate.error ?? improve.error;
  const edit = (next: { subject?: string; body?: string }) => {
    setDraft({ base: latest.id, ...text, ...next });
    setCopied(false);
  };
  const email = thread.channel === 'EMAIL' ? contact.email : null;

  return (
    <View style={{ gap: 10 }}>
      <View style={s.card}>
        {!linkedIn && (
          <>
            <Text style={s.small}>{t('subject')}</Text>
            <TextInput
              accessibilityLabel={t('subject')}
              value={text.subject}
              editable={open}
              onChangeText={(subject) => {
                edit({ subject });
              }}
              style={s.input}
            />
          </>
        )}
        <Text style={s.small}>{t('body')}</Text>
        <TextInput
          accessibilityLabel={t('body')}
          value={text.body}
          editable={open}
          multiline
          onChangeText={(body) => {
            edit({ body });
          }}
          style={[s.input, { minHeight: 180, paddingVertical: 10, textAlignVertical: 'top' }]}
        />
        {max !== undefined && (
          <>
            <Text style={[s.small, text.body.length > max && { color: colors.redText }]}>
              {t('chars', { count: text.body.length, max })}
            </Text>
            <Text style={s.small}>{t('linkedinLimit')}</Text>
          </>
        )}
        {latest.sourceLine !== '' && (
          <Tip text={t('sourceLineTip')}>
            <Pressable accessible style={{ gap: 2 }}>
              <IconText icon={Lock} color={colors.muted} style={[s.small, s.bold]}>
                {t('sourceLine')}
              </IconText>
              <Text style={s.small}>{latest.sourceLine}</Text>
            </Pressable>
          </Tip>
        )}
      </View>

      {latest.removed.length > 0 && (
        <Box tone="warn">
          <Text style={[s.warnText, s.bold]}>{t('removed', { count: latest.removed.length })}</Text>
          {latest.removed.map((sentence) => (
            <Text key={sentence} style={s.warnText}>
              • {sentence}
            </Text>
          ))}
        </Box>
      )}
      {error && <PeopleError error={error} />}

      <View style={s.row}>
        <TipButton
          label={copied ? t('copied') : t('copy')}
          lead={copied ? Check : Copy}
          tip={t('copyTip')}
          onPress={() => {
            const copy = outreachCopyText(
              linkedIn ? '' : text.subject,
              text.body,
              latest.sourceLine,
            );
            void Clipboard.setStringAsync(copy).then(() => {
              setCopied(true);
            });
          }}
        />
        {email && (
          <TipButton
            label={t('openMail')}
            tip={t('openMailTip')}
            onPress={() => {
              const subject = encodeURIComponent(text.subject);
              const body = encodeURIComponent(outreachCopyText('', text.body, latest.sourceLine));
              void Linking.openURL(`mailto:${email}?subject=${subject}&body=${body}`);
            }}
          />
        )}
        {open && (
          <TipButton
            label={t('save')}
            lead={Save}
            tip={t('saveTip')}
            tone="dark"
            disabled={!dirty || busy}
            onPress={() => {
              save.mutate({ step, subject: text.subject, body: text.body });
            }}
          />
        )}
        {open && thread.allowedActions.includes('REGENERATE') && (
          <TipButton
            label={t('regenerate')}
            lead={RefreshCw}
            tip={t('regenerateTip')}
            disabled={busy}
            onPress={() => {
              regenerate.mutate(step);
            }}
          />
        )}
      </View>
      {save.isSuccess && !dirty && (
        <View accessibilityLiveRegion="polite">
          <IconText icon={Check} color={colors.green} style={[s.small, { color: colors.green }]}>
            {t('saved')}
          </IconText>
        </View>
      )}
      {open && (
        <View style={s.row}>
          {TONES.map((tone) => {
            const label = t(`tone.${tone ?? 'NONE'}`);
            return (
              <TipButton
                key={tone ?? 'NONE'}
                label={tone ? label : `✦ ${label}`}
                tip={t('improveTip', { tone: label })}
                disabled={busy || aiLeft === 0}
                onPress={() => {
                  improve.mutate(
                    { step, tone },
                    {
                      onSuccess: (res) => {
                        setAiLeft(res.aiLeftToday);
                      },
                    },
                  );
                }}
              />
            );
          })}
        </View>
      )}
      {aiLeft !== null && <Text style={s.small}>{t('aiLeft', { left: aiLeft })}</Text>}
      <Versions
        thread={thread}
        step={step}
        count={revisions}
        onUse={
          open
            ? (message) => {
                setDraft({ base: latest.id, subject: message.subject, body: message.body });
              }
            : null
        }
      />
    </View>
  );
}
