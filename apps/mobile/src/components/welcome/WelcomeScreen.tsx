import type { GuideId } from '@jobsearch/data';
import {
  useFinishOnboarding,
  useMe,
  useMyApiKeys,
  useMyPoolKey,
  useMyProfile,
} from '@jobsearch/data';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, Circle, CircleCheck } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { IconText } from '../Icon';
import { Card, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { ResumeUpload } from '../resume/ResumeUpload';
import { AI_KINDS, KeyRows } from '../settings/KeysCard';
import { SetupCard } from '../setup/SetupCard';
import { GuideButton } from '../ui/Guide';
import { Tip } from '../ui/Tip';
import { TipButton } from '../ui/TipButton';

export const WELCOME_STEPS = ['key', 'ai', 'resume', 'done'] as const;
type Step = (typeof WELCOME_STEPS)[number];

/** A line of the last step: a green tick when it's done, an empty circle when not. */
function Done({ ok, text, guide }: { ok: boolean; text: string; guide?: GuideId }) {
  const line = (
    <IconText
      icon={ok ? CircleCheck : Circle}
      color={ok ? colors.green : colors.muted}
      style={s.text}
    >
      {text}
    </IconText>
  );
  if (ok || !guide) return line;
  // Not done yet: the ⓘ guide says how, with the buttons.
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1 }}>{line}</View>
      <GuideButton id={guide} />
    </View>
  );
}

/**
 * The first time you log in on the phone, as on the website: 1. job data key, 2. AI key,
 * 3. resume, 4. done. Any step can be skipped; finishing or skipping means it never shows again.
 */
export function WelcomeScreen() {
  const t = useTranslations('Welcome');
  const errorText = useErrorText();
  const me = useMe();
  const keys = useMyApiKeys();
  const pool = useMyPoolKey();
  const profile = useMyProfile();
  const finish = useFinishOnboarding();
  const [step, setStep] = useState<Step>('key');
  const [fileName, setFileName] = useState<string | null>(null);

  const lent = pool.data?.state === 'APPROVED';
  const key = !!keys.data?.some((k) => k.kind === 'JOBHUNTER') || lent;
  const aiKey = !!keys.data?.some((k) => k.kind === (me.data?.aiProvider ?? 'ANTHROPIC'));
  const resume = fileName ?? profile.data?.resumeFileName ?? null;
  const index = WELCOME_STEPS.indexOf(step);
  const ready = { key, ai: aiKey, resume: !!resume, done: true }[step];
  const done = (href: Href) => {
    finish.mutate(undefined, {
      onSuccess: () => {
        router.replace(href);
      },
    });
  };

  return (
    <ScrollView
      contentContainerStyle={{ padding: 12, gap: 12 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={[s.heading, { fontSize: 20 }]}>
            {t('title', { name: me.data?.name ?? '' })}
          </Text>
          <Text style={s.muted}>{t('intro')}</Text>
        </View>
        <Tip text={t('skipAllTip')}>
          <Pressable
            accessibilityRole="button"
            disabled={finish.isPending}
            onPress={() => {
              done('/');
            }}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <Text style={[s.muted, { textDecorationLine: 'underline' }]}>{t('skipAll')}</Text>
          </Pressable>
        </Tip>
      </View>
      <Text style={s.label}>
        {t('stepOf', { step: index + 1, total: WELCOME_STEPS.length, name: t(`steps.${step}`) })}
      </Text>

      {step === 'key' && (
        <Card title={t('key.title')}>
          <Text style={s.muted}>{t('key.where')}</Text>
          <Pressable
            accessibilityRole="link"
            onPress={() => {
              void Linking.openURL('https://jobspipe.dev');
            }}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <Text style={[s.label, { textDecorationLine: 'underline' }]}>{t('key.whereLink')}</Text>
          </Pressable>
          {lent && (
            <Text style={s.text}>{t('done.poolKey', { limit: pool.data?.limit ?? 0 })}</Text>
          )}
          <KeyRows kinds={['JOBHUNTER']} />
        </Card>
      )}
      {step === 'ai' && (
        <Card title={t('ai.title')}>
          <Text style={s.muted}>{t('ai.intro')}</Text>
          <KeyRows kinds={AI_KINDS} />
          <Text style={s.muted}>{t('ai.noKey')}</Text>
        </Card>
      )}
      {step === 'resume' && (
        <Card title={t('resume.title')}>
          <Text style={s.muted}>{t('resume.intro')}</Text>
          <ResumeUpload
            fileName={resume}
            onUploaded={(uploaded) => {
              setFileName(uploaded.resumeFileName);
            }}
          />
        </Card>
      )}
      {step === 'done' && (
        <Card title={t('done.title')}>
          <Done
            ok={key}
            text={
              lent
                ? t('done.poolKey', { limit: pool.data?.limit ?? 0 })
                : key
                  ? t('done.key')
                  : t('done.noKey')
            }
            guide="jobsPipeKey"
          />
          <Done ok={aiKey} text={aiKey ? t('done.aiKey') : t('done.noAiKey')} guide="aiKey" />
          <Done ok={!!resume} text={resume ? t('done.resume') : t('done.noResume')} />
          <Text style={s.muted}>{t('done.later')}</Text>
          <SetupCard compact />
          <Text style={s.label}>{t('whatsNext')}</Text>
          <Text style={s.text}>{t('nextUp.find')}</Text>
          <Text style={s.text}>{t('nextUp.today')}</Text>
          <Text style={s.text}>{t('nextUp.me')}</Text>
          <ErrorLine text={finish.isError && errorText(finish.error)} />
          <View style={s.row}>
            <TipButton
              label={t('done.find')}
              tip={t('done.findTip')}
              tone="dark"
              disabled={finish.isPending}
              onPress={() => {
                done('/find');
              }}
            />
            <TipButton
              label={t('done.jobs')}
              tip={t('done.jobsTip')}
              disabled={finish.isPending}
              onPress={() => {
                done('/');
              }}
            />
          </View>
        </Card>
      )}

      {step !== 'done' && (
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          {index > 0 ? (
            <TipButton
              label={t('back')}
              tip={t('backTip')}
              lead={ChevronLeft}
              onPress={() => {
                setStep(WELCOME_STEPS[index - 1] ?? 'key');
              }}
            />
          ) : (
            <View />
          )}
          <TipButton
            label={ready ? t('next') : t('skip')}
            tip={ready ? t('nextTip') : t('skipTip')}
            tone={ready ? 'dark' : 'outline'}
            lead={ChevronRight}
            onPress={() => {
              setStep(WELCOME_STEPS[index + 1] ?? 'done');
            }}
          />
        </View>
      )}
    </ScrollView>
  );
}
