import type { JobContact } from '@jobsearch/data';
import { useImproveOutreachDraft, useMarkOutreachSent, useOutreachDraft } from '@jobsearch/data';
import * as Clipboard from 'expo-clipboard';
import { Check, Copy, RotateCcw } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Linking, Text, TextInput, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { IconText } from '../Icon';
import { Tip } from '../ui/Tip';
import { Box, peopleStyles as s, TipButton } from '../ui/TipButton';
import { BackLink, PeopleError } from './PeopleError';

/** What you edit: starts as the template and becomes the AI's draft after "Improve". */
interface Draft {
  subject: string;
  body: string;
}

/** The email with the line about where their details came from, as it is copied and mailed. */
function fullText(text: Draft, sourceLine: string): string {
  return `${text.body}\n\n--\n${sourceLine}`;
}

/**
 * A message to one person, like the website's draft. The app never sends it: you copy it or open
 * your own mail app, then tick "I sent it". The source line (GDPR Art. 14) is always added.
 */
export function DraftView({
  jobId,
  contact,
  onBack,
}: {
  jobId: string;
  contact: JobContact;
  onBack: () => void;
}) {
  const t = useTranslations('People.draft');
  const format = useFormatter();
  const [language, setLanguage] = useState<string | undefined>(undefined);
  const input = { jobId, contactId: contact.id, language };
  const query = useOutreachDraft(input);
  const improve = useImproveOutreachDraft();
  const mark = useMarkOutreachSent();
  // Your edits per language; empty until you change something.
  const [edited, setEdited] = useState<Record<string, Draft>>({});
  const [removed, setRemoved] = useState<string[]>([]);
  const [sentAt, setSentAt] = useState<string | null | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  // Uses of "Improve" left today: from the last improve, else from the draft.
  const [aiLeft, setAiLeft] = useState<number | undefined>(undefined);
  const back = <BackLink label={t('back')} onPress={onBack} />;

  if (query.isPending) {
    return (
      <View style={s.page}>
        {back}
        <ActivityIndicator color={colors.black} accessibilityLabel={t('loading')} />
      </View>
    );
  }
  if (query.isError) {
    return (
      <View style={s.page}>
        {back}
        <PeopleError error={query.error} />
      </View>
    );
  }
  const draft = query.data;
  const left = aiLeft ?? draft.aiLeftToday;
  const lang = draft.language;
  const text = edited[lang] ?? { subject: draft.subject, body: draft.body };
  const edit = (next: Partial<Draft>) => {
    setEdited({ ...edited, [lang]: { ...text, ...next } });
    setCopied(false);
  };
  const sent = sentAt === undefined ? draft.sentAt : sentAt;
  const to = draft.to;

  return (
    <View style={s.page}>
      {back}
      <Text accessibilityRole="header" style={s.title}>
        {t('heading', { name: contact.name })}
      </Text>
      <View style={s.row}>
        <Text style={s.small}>{t('language')}</Text>
        {(['en', 'de'] as const).map((code) => (
          <TipButton
            key={code}
            label={code === 'en' ? 'English' : 'Deutsch'}
            tip={t('languageTip')}
            tone={lang === code ? 'dark' : 'outline'}
            onPress={() => {
              setLanguage(code);
              setRemoved([]);
              setCopied(false);
            }}
          />
        ))}
      </View>

      <View style={s.card}>
        <Text style={s.text}>
          <Text style={s.small}>{t('to')} </Text>
          {to ?? t('noEmail')}
        </Text>
        {draft.emailBounced && (
          <Text accessibilityRole="alert" style={s.error}>
            {t('bounced')}
          </Text>
        )}
        <Text style={s.small}>{t('subject')}</Text>
        <TextInput
          accessibilityLabel={t('subject')}
          value={text.subject}
          onChangeText={(subject) => {
            edit({ subject });
          }}
          style={s.input}
        />
        <Text style={s.small}>{t('body')}</Text>
        <TextInput
          accessibilityLabel={t('body')}
          value={text.body}
          multiline
          onChangeText={(body) => {
            edit({ body });
          }}
          style={[s.input, { minHeight: 200, paddingVertical: 10, textAlignVertical: 'top' }]}
        />
        <Text style={[s.small, s.bold]}>{t('art14')}</Text>
        <Text style={s.small}>{draft.sourceLine}</Text>
      </View>

      {removed.length > 0 && (
        <Box tone="warn">
          <Text style={[s.warnText, s.bold]}>{t('removed')}</Text>
          {removed.map((sentence) => (
            <Text key={sentence} style={s.warnText}>
              • {sentence}
            </Text>
          ))}
        </Box>
      )}
      {improve.isError && <PeopleError error={improve.error} />}
      {mark.isError && <PeopleError error={mark.error} />}

      <View style={s.row}>
        <TipButton
          label={copied ? t('copied') : t('copy')}
          lead={copied ? Check : Copy}
          tip={t('copyTip')}
          tone="dark"
          onPress={() => {
            void Clipboard.setStringAsync(
              `${text.subject}\n\n${fullText(text, draft.sourceLine)}`,
            ).then(() => {
              setCopied(true);
            });
          }}
        />
        {to && (
          <TipButton
            label={t('openMail')}
            tip={t('openMailTip')}
            onPress={() => {
              const subject = encodeURIComponent(text.subject);
              const body = encodeURIComponent(fullText(text, draft.sourceLine));
              void Linking.openURL(`mailto:${to}?subject=${subject}&body=${body}`);
            }}
          />
        )}
      </View>
      {copied && (
        <Text accessibilityRole="text" accessibilityLiveRegion="polite" style={s.small}>
          {t('copiedText')}
        </Text>
      )}
      <TipButton
        label={improve.isPending ? t('improving') : t('improve')}
        tip={t('improveTip')}
        disabled={improve.isPending || left === 0}
        onPress={() => {
          improve.mutate(input, {
            onSuccess: (better) => {
              setAiLeft(better.aiLeftToday);
              setEdited({ ...edited, [lang]: { subject: better.subject, body: better.body } });
              setRemoved(better.removed);
              setCopied(false);
            },
          });
        }}
      />
      <Tip text={t('aiLeftTip')}>
        <Text style={s.small}>{t('aiLeft', { left, limit: draft.aiDailyLimit })}</Text>
      </Tip>

      <View style={[s.card, s.row]}>
        {sent ? (
          <>
            <View style={s.grow}>
              <IconText icon={Check} color={colors.green} style={[s.text, { color: colors.green }]}>
                {t('sentOn', { date: format.dateTime(new Date(sent), { dateStyle: 'medium' }) })}
              </IconText>
            </View>
            <TipButton
              label={t('undoSent')}
              tip={t('undoSent')}
              icon={RotateCcw}
              disabled={mark.isPending}
              onPress={() => {
                mark.mutate({ input, sent: false }, { onSuccess: setSentAt });
              }}
            />
          </>
        ) : (
          <>
            <TipButton
              label={t('iSent')}
              tip={t('iSentTip')}
              tone="yes"
              icon={Check}
              disabled={mark.isPending}
              onPress={() => {
                mark.mutate({ input, sent: true }, { onSuccess: setSentAt });
              }}
            />
            <Text style={[s.text, s.grow]}>{t('iSent')}</Text>
          </>
        )}
      </View>
      <Text style={s.small}>{t('neverSends')}</Text>
    </View>
  );
}
