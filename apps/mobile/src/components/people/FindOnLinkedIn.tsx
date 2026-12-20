import type { LinkedInPerson, useFindPeopleOnLinkedIn } from '@jobsearch/data';
import { useAddFromSearch, useLinkedInSearchUsage, useMyApiKeys } from '@jobsearch/data';
import { Check, X, Zap } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { GuideButton } from '../ui/Guide';
import { Tip } from '../ui/Tip';
import { Box, peopleStyles as s, TipButton } from '../ui/TipButton';
import { PeopleError } from './PeopleError';

/** The list shows this many people at first; "Show all" opens the rest. */
const FIRST = 5;

type Find = ReturnType<typeof useFindPeopleOnLinkedIn>;

/**
 * "Find automatically" on the phone, like the website: one Brave search with your own key. The
 * key is added on the website (Settings › API keys); without one the button is greyed out.
 */
export function FindButton({ find }: { find: Find }) {
  const t = useTranslations('People.yourself');
  const hasKey = useMyApiKeys().data?.some((key) => key.kind === 'BRAVE') === true;
  return (
    <View style={{ gap: 4 }}>
      <TipButton
        label={find.isPending ? t('searchingAuto') : t('auto')}
        lead={find.isPending ? undefined : Zap}
        tip={hasKey ? t('autoTip') : t('autoNoKey')}
        tone="dark"
        disabled={!hasKey || find.isPending}
        onPress={() => {
          find.mutate();
        }}
      />
      {!hasKey && (
        <View style={[s.row, { alignItems: 'center' }]}>
          <Text style={[s.small, s.grow]}>{t('autoNoKey')}</Text>
          <GuideButton id="braveKey" />
        </View>
      )}
    </View>
  );
}

/** What Brave found: shown once, never saved. The tick adds the person, the X hides them. */
export function LinkedInResults({ jobId, find }: { jobId: string; find: Find }) {
  const t = useTranslations('People.yourself');
  const tr = useTranslations('People.role');
  const usage = useLinkedInSearchUsage();
  const add = useAddFromSearch(jobId);
  const [done, setDone] = useState<{ answer: unknown; urls: ReadonlySet<string> }>({
    answer: null,
    urls: new Set(),
  });
  const [all, setAll] = useState(false);
  const answer = find.data;
  const urls = done.answer === answer ? done.urls : new Set<string>();
  const hide = (person: LinkedInPerson) => {
    setDone({ answer, urls: new Set([...urls, person.url]) });
  };

  if (find.isError) return <PeopleError error={find.error} />;
  if (!answer) return null;
  const counter = usage.data
    ? t('today', { used: usage.data.limit - usage.data.left, limit: usage.data.limit })
    : null;
  if (answer.people.length === 0) {
    return (
      <Box tone="info">
        <Text style={[s.text, s.bold]}>{t('noneTitle')}</Text>
        <Text style={s.small}>{t('noneText')}</Text>
        {counter && <Text style={s.small}>{counter}</Text>}
      </Box>
    );
  }
  const people = answer.people.filter((p) => !urls.has(p.url));
  const shown = all ? people : people.slice(0, FIRST);
  return (
    <View style={s.card}>
      <Text accessibilityRole="header" style={[s.text, s.bold]}>
        {t('foundTitle', { count: people.length })}
      </Text>
      <Text style={s.small}>{t('fromResults')}</Text>
      {shown.map((person) => (
        <View key={person.url} style={[s.row, { alignItems: 'center' }]}>
          <View style={s.grow}>
            <Text style={s.name}>{person.name}</Text>
            {person.roleKind !== 'OTHER' && (
              <Text style={[s.small, s.bold]}>{tr(person.roleKind)}</Text>
            )}
            {person.title && <Text style={s.small}>{person.title}</Text>}
            <Tip text={t('openProfile')}>
              <Pressable
                accessibilityRole="link"
                onPress={() => {
                  void Linking.openURL(person.url);
                }}
              >
                <Text style={s.link}>{person.url.replace(/^https:\/\/(www\.)?/, '')}</Text>
              </Pressable>
            </Tip>
          </View>
          <TipButton
            label={t('addOne')}
            tip={t('addOne')}
            tone="yes"
            icon={Check}
            disabled={add.isPending}
            onPress={() => {
              void add.add(person, t('savedNote')).then(() => {
                hide(person);
              });
            }}
          />
          <TipButton
            label={t('skipOne')}
            tip={t('skipOne')}
            tone="no"
            icon={X}
            onPress={() => {
              hide(person);
            }}
          />
        </View>
      ))}
      {!all && people.length > FIRST && (
        <TipButton
          label={t('showAll', { count: people.length })}
          tip={t('showAll', { count: people.length })}
          onPress={() => {
            setAll(true);
          }}
        />
      )}
      {add.isError && <PeopleError error={add.error} />}
      <Text style={s.small}>
        {t('listNote')}
        {counter ? ` · ${counter}` : ''}
      </Text>
    </View>
  );
}
