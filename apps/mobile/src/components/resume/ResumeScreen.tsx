import type { Profile } from '@jobsearch/data';
import {
  RESUME_LANGUAGES,
  useCoverLetterTemplate,
  useDeleteLanguageResume,
  useMyProfile,
  useSaveCoverLetterTemplate,
  useUploadLanguageResume,
} from '@jobsearch/data';
import { Check, FileText, FileUp, Palette, X } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { pickResumeFile } from '../../lib/pickFile';
import { useErrorText } from '../../lib/useErrorText';
import { ChoiceChips } from '../ChoiceChips';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { MenuPicker } from '../ui/MenuPicker';
import { TipButton } from '../ui/TipButton';
import { ResumeLook } from './ResumeLook';
import { ResumeSections } from './ResumeSections';
import { ResumeUpload } from './ResumeUpload';

/** Your resume in other languages: each one, and a file for a new language. */
function OtherLanguages({ profile }: { profile: Profile }) {
  const t = useTranslations('Resume');
  const errorText = useErrorText();
  const upload = useUploadLanguageResume();
  const remove = useDeleteLanguageResume();
  const name = (code: string) => RESUME_LANGUAGES[code] ?? code;
  const taken = new Set([profile.resumeLanguage, ...profile.otherResumes.map((r) => r.language)]);
  const free = Object.keys(RESUME_LANGUAGES).filter((code) => !taken.has(code));
  const [language, setLanguage] = useState(free[0] ?? '');
  const pick = free.includes(language) ? language : (free[0] ?? '');
  const error = upload.error ?? remove.error;
  return (
    <Card title={t('languagesTitle')}>
      <Text style={s.muted}>{t('languagesIntro', { language: name(profile.resumeLanguage) })}</Text>
      {profile.otherResumes.map((resume) => (
        <View key={resume.language} style={s.row}>
          <Text style={[s.text, { flex: 1 }]}>
            {name(resume.language)} · {resume.fileName ?? t('pasted')}
          </Text>
          <TipButton
            label={t('removeLanguage', { language: name(resume.language) })}
            tip={t('removeLanguage', { language: name(resume.language) })}
            icon={X}
            tone="no"
            disabled={remove.isPending}
            onPress={() => {
              remove.mutate(resume.language);
            }}
          />
        </View>
      ))}
      {free.length > 0 && (
        <>
          <Text style={s.label}>{t('addLanguage')}</Text>
          <ChoiceChips options={free} value={pick} label={name} onPick={setLanguage} />
          <View style={s.row}>
            <TipButton
              label={
                upload.isPending ? t('uploading') : t('uploadLanguage', { language: name(pick) })
              }
              tip={t('uploadTip')}
              lead={upload.isPending ? undefined : FileUp}
              disabled={upload.isPending}
              onPress={() => {
                void pickResumeFile().then((file) => {
                  if (file) upload.mutate({ language: pick, file });
                });
              }}
            />
          </View>
        </>
      )}
      <ErrorLine text={error && errorText(error)} />
    </Card>
  );
}

/** The cover letter template: {company} and {job} become each job's details. */
function LetterTemplate({ language }: { language: string }) {
  const t = useTranslations('Resume');
  const errorText = useErrorText();
  const template = useCoverLetterTemplate(language);
  const save = useSaveCoverLetterTemplate();
  const [text, setText] = useState<string | null>(null);
  const value = text ?? template.data?.text ?? '';
  return (
    <Card title={t('letterTitle')}>
      <Text style={s.muted}>{t('letterIntro')}</Text>
      {template.data ? (
        <>
          <TextInput
            accessibilityLabel={t('letterTitle')}
            multiline
            value={value}
            onChangeText={setText}
            style={[s.input, { minHeight: 160, textAlignVertical: 'top', paddingTop: 10 }]}
          />
          <View style={s.row}>
            <TipButton
              label={save.isPending ? t('saving') : t('saveLetter')}
              tip={t('saveLetterTip')}
              tone="dark"
              lead={Check}
              disabled={save.isPending || text === null}
              onPress={() => {
                save.mutate(
                  { language, text: value },
                  {
                    onSuccess: () => {
                      setText(null);
                    },
                  },
                );
              }}
            />
            {save.isSuccess && text === null && <Text style={s.muted}>{t('letterSaved')}</Text>}
          </View>
          <ErrorLine text={save.isError && errorText(save.error)} />
        </>
      ) : (
        <TabState error={template.error} loadingLabel={t('loading')} />
      )}
    </Card>
  );
}

/** The Resume tab's two steps, like the website's Resume page. */
export const RESUME_STEPS = ['content', 'look'] as const;
export type ResumeStep = (typeof RESUME_STEPS)[number];

/**
 * The Resume tab. Content: upload a new file, the sections at a glance, your resume in other
 * languages and the cover letter template. Look: template, colour, font and size, with the PDF
 * live below and Save or share. Editing the words section by section stays on the website.
 */
export function ResumeScreen() {
  const t = useTranslations('Resume');
  const profile = useMyProfile();
  const [step, setStep] = useState<ResumeStep>('content');
  if (!profile.data) {
    return (
      <View style={{ padding: 12 }}>
        <TabState error={profile.error} loadingLabel={t('loading')} />
      </View>
    );
  }
  return (
    <ScrollView
      contentContainerStyle={{ padding: 12, gap: 12 }}
      keyboardShouldPersistTaps="handled"
    >
      <MenuPicker
        title={t('steps.title')}
        tip={t('steps.tip')}
        value={step}
        options={[
          { key: 'content', label: t('steps.content'), icon: FileText },
          { key: 'look', label: t('steps.look'), icon: Palette },
        ]}
        onChange={setStep}
      />
      {step === 'content' ? (
        <>
          <Card title={t('title')}>
            <ResumeUpload fileName={profile.data.resumeFileName} />
          </Card>
          <ResumeSections />
          <OtherLanguages profile={profile.data} />
          <LetterTemplate language={profile.data.resumeLanguage} />
          <Text style={[s.muted, { paddingHorizontal: 4 }]}>{t('webNote')}</Text>
        </>
      ) : (
        <ResumeLook language={profile.data.resumeLanguage} />
      )}
    </ScrollView>
  );
}
