import type { JobInsights, JobResume } from '@jobsearch/data';
import { useEditJobResume, useSaveJobResumeText } from '@jobsearch/data';
import * as Clipboard from 'expo-clipboard';
import { Check, ClipboardPaste } from 'lucide-react-native';
import { useState } from 'react';
import { Text, TextInput } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../../lib/useErrorText';
import { TipButton } from '../../ui/TipButton';
import { Card, tabStyles as s } from '../parts';
import { KitTerms } from './KitTerms';

const BOX = { minHeight: 140, textAlignVertical: 'top', paddingTop: 10 } as const;

/** The three parts of a saved reply, to change words before you send them. */
function EditParts({ jobId, kit }: { jobId: string; kit: JobResume }) {
  const t = useTranslations('Kit');
  const errorText = useErrorText();
  const edit = useEditJobResume();
  const [parts, setParts] = useState({
    resume: kit.text,
    coverLetter: kit.coverLetter,
    formAnswers: kit.formAnswers,
  });
  const changed =
    parts.resume !== kit.text ||
    parts.coverLetter !== kit.coverLetter ||
    parts.formAnswers !== kit.formAnswers;
  return (
    <Card title={t('editTitle')}>
      {(['resume', 'coverLetter', 'formAnswers'] as const).map((key) => (
        <TextInput
          key={key}
          accessibilityLabel={t(`parts.${key}`)}
          placeholder={t(`parts.${key}`)}
          multiline
          value={parts[key]}
          onChangeText={(text) => {
            setParts({ ...parts, [key]: text });
          }}
          style={[s.input, BOX]}
        />
      ))}
      <TipButton
        label={edit.isPending ? t('saving') : t('saveEdits')}
        tip={t('saveEditsTip')}
        lead={Check}
        tone="dark"
        disabled={!changed || edit.isPending}
        onPress={() => {
          edit.mutate({ jobId, ...parts });
        }}
      />
      {edit.isError && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(edit.error)}
        </Text>
      )}
    </Card>
  );
}

/**
 * Step 2: paste Claude's reply (one tap takes it from the clipboard), then change any words,
 * decide on the keywords still missing, and read Claude's notes.
 */
export function KitReply({ insights }: { insights: JobInsights }) {
  const t = useTranslations('Kit');
  const errorText = useErrorText();
  const save = useSaveJobResumeText();
  const [reply, setReply] = useState('');
  const kit = insights.jobResume;
  const jobId = insights.jobId;
  return (
    <>
      <Card title={kit ? t('replyAgain') : t('replyTitle')}>
        <TipButton
          label={t('paste')}
          tip={t('pasteTip')}
          lead={ClipboardPaste}
          onPress={() => {
            void Clipboard.getStringAsync().then(setReply);
          }}
        />
        <TextInput
          accessibilityLabel={t('replyLabel')}
          placeholder={t('replyLabel')}
          multiline
          value={reply}
          onChangeText={setReply}
          style={[s.input, BOX]}
        />
        <TipButton
          label={save.isPending ? t('saving') : t('saveReply')}
          tip={t('saveReplyTip')}
          lead={Check}
          tone="dark"
          disabled={reply.trim() === '' || save.isPending}
          onPress={() => {
            save.mutate(
              { jobId, text: reply.trim() },
              {
                onSuccess: () => {
                  setReply('');
                },
              },
            );
          }}
        />
        {save.isError && (
          <Text accessibilityRole="alert" style={s.error}>
            {errorText(save.error)}
          </Text>
        )}
      </Card>
      {kit && (
        <>
          {kit.score !== null && (
            <Text style={s.muted}>
              {t('scoreAfter', { before: insights.score ?? 0, after: kit.score })}
            </Text>
          )}
          <EditParts key={kit.updatedAt} jobId={jobId} kit={kit} />
          {kit.stillMissing.length > 0 && (
            <Card title={t('missingTitle')}>
              <KitTerms
                jobId={jobId}
                terms={kit.stillMissing.map((term) => ({
                  term,
                  covered: false,
                  keyword: insights.keywords.some((k) => k.term === term),
                }))}
              />
            </Card>
          )}
          {kit.claudeCheck.trim() !== '' && (
            <Card title={t('notesTitle')}>
              <Text selectable style={s.text}>
                {kit.claudeCheck}
              </Text>
            </Card>
          )}
        </>
      )}
    </>
  );
}
