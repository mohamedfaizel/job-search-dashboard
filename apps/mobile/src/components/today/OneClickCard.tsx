import { useChromeJobs, useDeleteJobs, useSetSkipRules, useSkipRules } from '@jobsearch/data';
import { Ban, Check, ExternalLink, X } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { Card, tabStyles as s } from '../job/parts';
import { TipButton } from '../ui/TipButton';

/**
 * "Skip titles with …": adds a word to Jobs I never want, so the next alert emails skip such
 * jobs by themselves. After an X it also names the job that was removed. Same as the website.
 */
function SkipRuleOffer({ title, onClose }: { title: string | null; onClose: () => void }) {
  const t = useTranslations('Today');
  const errorText = useErrorText();
  const rules = useSkipRules();
  const save = useSetSkipRules();
  const [word, setWord] = useState('');
  const [added, setAdded] = useState<string | null>(null);
  const clean = word.trim();
  return (
    <View style={{ gap: 6 }} accessibilityLiveRegion="polite">
      <View style={s.row}>
        <Text style={[s.text, { flex: 1 }]}>
          {added
            ? t('ruleAdded', { word: added })
            : title
              ? t('removed', { title })
              : t('skipIntro')}
        </Text>
        <TipButton label={t('ruleClose')} tip={t('ruleClose')} icon={X} onPress={onClose} />
      </View>
      {!added && (
        <View style={s.row}>
          <TextInput
            accessibilityLabel={t('ruleAsk')}
            placeholder={t('rulePlaceholder')}
            value={word}
            onChangeText={setWord}
            maxLength={60}
            autoCapitalize="none"
            autoFocus
            style={[s.input, { flex: 1 }]}
          />
          <TipButton
            label={t('ruleAdd')}
            tip={t('ruleAddTip')}
            tone="yes"
            icon={Check}
            disabled={!clean || !rules.data || save.isPending}
            onPress={() => {
              if (!rules.data) return;
              save.mutate(
                { words: [...rules.data.words, clean], skipGerman: rules.data.skipGerman },
                {
                  onSuccess: () => {
                    setAdded(clean);
                  },
                },
              );
            }}
          />
        </View>
      )}
      {save.isError && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(save.error)}
        </Text>
      )}
    </View>
  );
}

/**
 * Jobs that need one click: alert jobs whose full ad no free source had. "Get it now" opens the
 * ad; share it back to this app to add the full ad. X removes the job for good. "Skip title"
 * opens the skip-rule box above the list any time, and an X opens it too.
 */
export function OneClickCard() {
  const t = useTranslations('Today');
  const errorText = useErrorText();
  const jobs = useChromeJobs();
  const remove = useDeleteJobs();
  const [removed, setRemoved] = useState<string | null>(null);
  const [skipOpen, setSkipOpen] = useState(false);
  const total = jobs.data?.total ?? 0;
  if (total === 0 && !jobs.error && !removed) return null;
  const list = jobs.data?.batch ?? [];
  const closeSkip = () => {
    setSkipOpen(false);
    setRemoved(null);
  };
  return (
    <Card
      title={t('oneClickTitle', { count: total })}
      action={
        <TipButton
          label={t('skip')}
          tip={t('skipTip')}
          tone={skipOpen ? 'gold' : 'outline'}
          lead={Ban}
          onPress={() => {
            if (skipOpen) closeSkip();
            else setSkipOpen(true);
          }}
        />
      }
    >
      <Text style={s.muted}>{t('oneClickHint')}</Text>
      {skipOpen && <SkipRuleOffer key={removed ?? ''} title={removed} onClose={closeSkip} />}
      {list.map((job) => (
        <View key={job.jobId} style={s.row}>
          <Text style={[s.text, { flex: 1 }]}>
            {job.title} · {job.company}
          </Text>
          <TipButton
            label={t('get')}
            tip={t('getTip')}
            lead={ExternalLink}
            onPress={() => {
              void Linking.openURL(job.url);
            }}
          />
          <TipButton
            label={t('remove', { title: job.title })}
            tip={t('remove', { title: job.title })}
            tone="no"
            icon={X}
            disabled={remove.isPending}
            onPress={() => {
              remove.mutate([job.jobId], {
                onSuccess: () => {
                  setRemoved(job.title);
                  setSkipOpen(true);
                },
              });
            }}
          />
        </View>
      ))}
      {total > list.length && (
        <Text style={s.muted}>{t('more', { count: total - list.length })}</Text>
      )}
      {(remove.error ?? jobs.error) && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(remove.error ?? jobs.error)}
        </Text>
      )}
    </Card>
  );
}
