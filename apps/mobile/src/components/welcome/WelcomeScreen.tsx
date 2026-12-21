import type { Profile } from '@jobsearch/data';
import {
  profileToInput,
  useFinishOnboarding,
  useMe,
  useMyApiKeys,
  useMyProfile,
  useUpdateProfile,
} from '@jobsearch/data';
import { router } from 'expo-router';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { Card, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { ResumeUpload } from '../resume/ResumeUpload';
import { KeyRows } from '../settings/KeysCard';
import { TipButton } from '../ui/TipButton';

/** The three must-do steps, as on the website. */
export const SETUP_STEPS = ['resume', 'personal', 'ai'] as const;
type Step = (typeof SETUP_STEPS)[number];

/** Gemini first: it is the default AI and has a key at no cost to start. */
const SETUP_AIS = ['GEMINI', 'ANTHROPIC', 'OPENAI', 'NOVA'] as const;

export const DETAIL_FIELDS = [
  'firstName',
  'lastName',
  'targetRole',
  'address',
  'phone',
  'workPermit',
  'languages',
] as const;
type DetailField = (typeof DETAIL_FIELDS)[number];
type Details = Record<DetailField, string>;

function detailsOf(profile: Profile | null | undefined): Details {
  return {
    firstName: profile?.firstName ?? '',
    lastName: profile?.lastName ?? '',
    targetRole: profile?.targetRoles[0] ?? '',
    address: profile?.address ?? '',
    phone: profile?.phone ?? '',
    workPermit: profile?.workPermit ?? '',
    languages: (profile?.languages ?? []).join(', '),
  };
}

/** The step dots: done steps black, the current one gold. */
function Dots({ index }: { index: number }) {
  const t = useTranslations('SetupFlow');
  return (
    <View style={styles.dots} accessibilityLabel={t('stepOf', { step: index + 1, total: 3 })}>
      {SETUP_STEPS.map((step, i) => (
        <View key={step} style={styles.dotItem}>
          <View
            style={[
              styles.dot,
              i === index && { backgroundColor: colors.gold },
              i < index && { backgroundColor: colors.black },
            ]}
          >
            <Text style={[styles.dotText, i < index && { color: colors.gold }]}>{i + 1}</Text>
          </View>
          <Text style={[s.muted, i === index && { color: colors.text, fontWeight: '700' }]}>
            {t(`steps.${step}`)}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Step 2: the details read from the resume. Empty ones are gold, and Next waits for them. */
function DetailsStep({
  profile,
  onBack,
  onNext,
}: {
  profile: Profile | null | undefined;
  onBack: () => void;
  onNext: () => void;
}) {
  const t = useTranslations('SetupFlow');
  const errorText = useErrorText();
  const update = useUpdateProfile();
  const [details, setDetails] = useState<Details>(() => detailsOf(profile));
  // The job title is nice to have; the six the set-up ring counts must be filled.
  const open = DETAIL_FIELDS.filter((f) => f !== 'targetRole' && !details[f].trim());

  const save = () => {
    if (!profile) return;
    const role = details.targetRole.trim();
    update.mutate(
      {
        ...profileToInput(profile),
        firstName: details.firstName.trim(),
        lastName: details.lastName.trim(),
        address: details.address.trim(),
        phone: details.phone.trim(),
        workPermit: details.workPermit.trim(),
        targetRoles: role
          ? [role, ...profile.targetRoles.filter((r) => r !== role)]
          : profile.targetRoles,
        languages: details.languages
          .split(/[,;\n]/)
          .map((l) => l.trim())
          .filter(Boolean),
      },
      { onSuccess: onNext },
    );
  };

  return (
    <Card title={t('details.title')}>
      <Text style={s.muted}>{t('details.intro')}</Text>
      {DETAIL_FIELDS.map((name) => {
        const missing = name !== 'targetRole' && !details[name].trim();
        return (
          <View key={name} style={{ gap: 4 }}>
            <Text style={s.label}>{t(`details.fields.${name}`)}</Text>
            <TextInput
              accessibilityLabel={t(`details.fields.${name}`)}
              value={details[name]}
              placeholder={t(`details.placeholders.${name}`)}
              onChangeText={(value) => {
                setDetails({ ...details, [name]: value });
              }}
              style={[s.input, missing && styles.missing]}
            />
          </View>
        );
      })}
      <ErrorLine text={update.isError && errorText(update.error)} />
      {open.length > 0 && (
        <Text style={[s.muted, { color: colors.orange }]}>
          {t('details.left', { count: open.length })}
        </Text>
      )}
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <TipButton label={t('back')} tip={t('backTip')} lead={ChevronLeft} onPress={onBack} />
        <TipButton
          label={t('next')}
          tip={open.length ? t('details.fillGold') : t('nextTip')}
          tone="gold"
          lead={ChevronRight}
          disabled={open.length > 0 || update.isPending}
          onPress={save}
        />
      </View>
    </Card>
  );
}

/**
 * The set-up a new account must do on the phone, as on the website: 1. upload your resume,
 * 2. check the details read from it, 3. add an AI key (Gemini first; "Skip for now" is allowed).
 * The other set-up steps wait in the ring on the Me tab.
 */
export function WelcomeScreen() {
  const t = useTranslations('SetupFlow');
  const errorText = useErrorText();
  const keys = useMyApiKeys();
  const me = useMe();
  const profile = useMyProfile();
  const finish = useFinishOnboarding();
  const [step, setStep] = useState<Step>('resume');
  const [fileName, setFileName] = useState<string | null>(null);
  const resume = fileName ?? profile.data?.resumeFileName ?? null;
  const aiKey = !!keys.data?.some((k) => (SETUP_AIS as readonly string[]).includes(k.kind));
  const index = SETUP_STEPS.indexOf(step);
  const done = () => {
    finish.mutate(undefined, {
      onSuccess: () => {
        router.replace('/');
      },
    });
  };

  return (
    <ScrollView
      contentContainerStyle={{ padding: 12, gap: 12 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.bar}>
        <Text accessibilityRole="header" style={styles.barTitle}>
          {t('title', { name: me.data?.name ?? '' })}
        </Text>
        <Dots index={index} />
      </View>

      {step === 'resume' && (
        <Card title={t('resume.title')}>
          <Text style={s.muted}>{t('resume.intro')}</Text>
          <ResumeUpload
            fileName={resume}
            onUploaded={(uploaded) => {
              setFileName(uploaded.resumeFileName);
            }}
          />
          <Text style={s.muted}>{t('resume.hint')}</Text>
          <View style={[s.row, { justifyContent: 'flex-end' }]}>
            <TipButton
              label={t('next')}
              tip={resume ? t('nextTip') : t('resume.needFile')}
              tone="gold"
              lead={ChevronRight}
              disabled={!resume}
              onPress={() => {
                setStep('personal');
              }}
            />
          </View>
        </Card>
      )}
      {step === 'personal' && (
        <DetailsStep
          // Starts again from the newest profile, read from the file just uploaded.
          key={profile.dataUpdatedAt}
          profile={profile.data}
          onBack={() => {
            setStep('resume');
          }}
          onNext={() => {
            setStep('ai');
          }}
        />
      )}
      {step === 'ai' && (
        <Card title={t('ai.title')}>
          <Text style={s.muted}>{t('ai.intro')}</Text>
          <KeyRows kinds={SETUP_AIS} />
          <Text style={s.muted}>{t('ai.why')}</Text>
          <ErrorLine text={finish.isError && errorText(finish.error)} />
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <TipButton
              label={t('back')}
              tip={t('backTip')}
              lead={ChevronLeft}
              onPress={() => {
                setStep('personal');
              }}
            />
            {aiKey ? (
              <TipButton
                label={t('ai.finish')}
                tip={t('ai.finishTip')}
                tone="gold"
                lead={ChevronRight}
                disabled={finish.isPending}
                onPress={done}
              />
            ) : (
              <TipButton
                label={t('ai.skip')}
                tip={t('ai.skipTip')}
                tone="outline"
                disabled={finish.isPending}
                onPress={done}
              />
            )}
          </View>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.black, borderRadius: 12, padding: 12, gap: 10 },
  barTitle: { color: colors.white, fontSize: 18, fontWeight: '700' },
  dots: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  dotItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.white,
    borderRadius: 999,
    paddingVertical: 3,
    paddingHorizontal: 8,
  },
  dot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotText: { fontSize: 11, fontWeight: '700', color: colors.text },
  missing: { borderColor: colors.gold, backgroundColor: colors.orangeBg },
});
