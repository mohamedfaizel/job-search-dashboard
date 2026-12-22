import type { Profile, StoryDraft } from '@jobsearch/data';
import {
  profileToInput,
  useDraftStory,
  useMyProfile,
  useSetSkipRules,
  useSkipRules,
  useUpdateProfile,
} from '@jobsearch/data';
import { Check, X } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { chipStyles } from '../find/chips';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { TipButton } from '../ui/TipButton';
import { ErrorLine, Field, splitList, SwitchRow } from './form';
import { AchievementsCard, StoryBankCard } from './StoryCards';

/** The fields the phone shows, as text: lists are "a, b, c". */
function formFrom(profile: Profile) {
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    headline: profile.headline,
    phone: profile.phone,
    targetRoles: profile.targetRoles.join(', '),
    locations: profile.locations.join(', '),
    skills: profile.skills.join(', '),
    languages: profile.languages.join(', '),
  };
}
type ProfileForm = ReturnType<typeof formFrom>;

/** Your main profile fields. Application answers and message templates stay on the web. */
function ProfileCard({ profile }: { profile: Profile }) {
  const t = useTranslations('Profile');
  const errorText = useErrorText();
  const update = useUpdateProfile();
  const [form, setForm] = useState(() => formFrom(profile));
  const set = (key: keyof ProfileForm) => (value: string) => {
    setForm({ ...form, [key]: value });
  };
  const save = () => {
    update.mutate({
      ...profileToInput(profile),
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      headline: form.headline.trim(),
      phone: form.phone.trim(),
      targetRoles: splitList(form.targetRoles),
      locations: splitList(form.locations),
      skills: splitList(form.skills),
      languages: splitList(form.languages),
    });
  };
  return (
    <Card title={t('aboutTitle')}>
      <Field label={t('firstName')} value={form.firstName} onChangeText={set('firstName')} />
      <Field label={t('lastName')} value={form.lastName} onChangeText={set('lastName')} />
      <Field label={t('headline')} value={form.headline} onChangeText={set('headline')} />
      <Field
        label={t('phone')}
        value={form.phone}
        onChangeText={set('phone')}
        keyboardType="phone-pad"
      />
      <Field
        label={t('targetRoles')}
        hint={t('listHint')}
        value={form.targetRoles}
        onChangeText={set('targetRoles')}
      />
      <Field
        label={t('locations')}
        hint={t('listHint')}
        value={form.locations}
        onChangeText={set('locations')}
      />
      <Field
        label={t('skills')}
        hint={t('listHint')}
        value={form.skills}
        onChangeText={set('skills')}
      />
      <Field
        label={t('languages')}
        hint={t('languagesHint')}
        value={form.languages}
        onChangeText={set('languages')}
      />
      <View style={s.row}>
        <TipButton
          label={update.isPending ? t('saving') : t('save')}
          tip={t('saveTip')}
          tone="dark"
          lead={Check}
          disabled={update.isPending}
          onPress={save}
        />
        {update.isSuccess && <Text style={s.muted}>{t('saved')}</Text>}
      </View>
      <ErrorLine text={update.isError && errorText(update.error)} />
    </Card>
  );
}

/**
 * Jobs I never want: title words every saved search skips, and the German switch. Each change
 * saves at once, like on the website.
 */
export function NeverWantCard() {
  const t = useTranslations('Profile.never');
  const errorText = useErrorText();
  const rules = useSkipRules();
  const save = useSetSkipRules();
  const [word, setWord] = useState('');
  const data = rules.data;
  const clean = word.trim().toLowerCase();
  return (
    <Card title={t('title')}>
      <Text style={s.muted}>{t('intro')}</Text>
      {data ? (
        <>
          {data.words.length === 0 ? (
            <Text style={s.muted}>{t('none')}</Text>
          ) : (
            <View style={chipStyles.chips}>
              {data.words.map((w) => (
                <View key={w} style={[chipStyles.chip, s.row, { paddingRight: 4 }]}>
                  <Text style={chipStyles.chipText}>{w}</Text>
                  <TipButton
                    label={t('remove', { word: w })}
                    tip={t('remove', { word: w })}
                    icon={X}
                    tone="no"
                    disabled={save.isPending}
                    onPress={() => {
                      save.mutate({ ...data, words: data.words.filter((x) => x !== w) });
                    }}
                  />
                </View>
              ))}
            </View>
          )}
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Field
                label={t('add')}
                placeholder={t('placeholder')}
                value={word}
                onChangeText={setWord}
                autoCapitalize="none"
                maxLength={60}
              />
            </View>
            <TipButton
              label={t('addButton')}
              tip={t('addTip')}
              icon={Check}
              tone="yes"
              disabled={!clean || save.isPending || data.words.includes(clean)}
              onPress={() => {
                save.mutate(
                  { ...data, words: [...data.words, clean] },
                  {
                    onSuccess: () => {
                      setWord('');
                    },
                  },
                );
              }}
            />
          </View>
          <SwitchRow
            label={t('german')}
            hint={t('germanHint')}
            value={data.skipGerman}
            disabled={save.isPending}
            onChange={(on) => {
              save.mutate({ ...data, skipGerman: on });
            }}
          />
          <ErrorLine text={save.isError && errorText(save.error)} />
        </>
      ) : (
        <TabState error={rules.error} loadingLabel={t('loading')} />
      )}
    </Card>
  );
}

/**
 * Me > Profile: your main fields, your achievements, your story bank (with suggested stories),
 * then Jobs I never want. "Make story" on an achievement opens its draft in the Story bank.
 */
export function ProfileScreen() {
  const t = useTranslations('Profile');
  const profile = useMyProfile();
  const draft = useDraftStory();
  const [opened, setOpened] = useState<StoryDraft | null>(null);
  const openLine = (line: string) => {
    setOpened(null);
    draft.mutate(line, { onSuccess: setOpened });
  };
  return (
    <ScrollView
      contentContainerStyle={{ padding: 12, gap: 12 }}
      keyboardShouldPersistTaps="handled"
    >
      {profile.data ? (
        <>
          <ProfileCard profile={profile.data} />
          <AchievementsCard profile={profile.data} onMakeStory={openLine} />
          <StoryBankCard
            opened={opened}
            writing={draft.isPending}
            error={draft.error}
            onOpen={openLine}
            onClose={() => {
              setOpened(null);
            }}
          />
        </>
      ) : (
        <TabState error={profile.error} loadingLabel={t('loading')} />
      )}
      <NeverWantCard />
      <Text style={[s.muted, { paddingHorizontal: 4 }]}>{t('webNote')}</Text>
    </ScrollView>
  );
}
