import type { SyncJobsResult } from '@jobsearch/data';
import {
  countriesIn,
  MAX_TITLES,
  similarTitles,
  useSaveSearch,
  useSyncJobs,
} from '@jobsearch/data';
import { router } from 'expo-router';
import { Bookmark, Link, Plus, Save, Search } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocale, useTranslations } from 'use-intl';
import type { MarketForm } from '../../lib/marketInput';
import {
  AGE_STEPS,
  DEFAULT_MARKET,
  marketInput,
  marketProblem,
  marketSavedInput,
} from '../../lib/marketInput';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { ChoiceChips } from '../ChoiceChips';
import { chipStyles } from '../find/chips';
import { SearchTipsCard } from '../find/SearchTipsCard';
import { Icon } from '../Icon';
import { Card, tabStyles as s } from '../job/parts';
import { ShareJob } from '../ShareJob';
import { MenuPicker } from '../ui/MenuPicker';
import { TipButton } from '../ui/TipButton';
import { ChipInput } from './ChipInput';
import { SourceList } from './SourceList';

/** How many similar titles show at once; adding one shows the next. */
const IDEAS_SHOWN = 8;

/** "Add similar titles": tap one to add it to your titles. A built-in list, no AI. */
function TitleIdeas({ titles, onAdd }: { titles: string[]; onAdd: (title: string) => void }) {
  const t = useTranslations('Market');
  const ideas = similarTitles(titles).slice(0, IDEAS_SHOWN);
  if (ideas.length === 0 || titles.length >= MAX_TITLES) return null;
  return (
    <View style={styles.ideas}>
      <Text style={s.muted}>{t('similar')}</Text>
      <View style={chipStyles.chips}>
        {ideas.map((idea) => (
          <Pressable
            key={idea}
            accessibilityRole="button"
            accessibilityLabel={t('addIdea', { title: idea })}
            onPress={() => {
              onAdd(idea);
            }}
            style={[chipStyles.chip, styles.idea]}
          >
            <Icon icon={Plus} size="xs" color={colors.text} />
            <Text style={chipStyles.chipText}>{idea}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** "Found 12 jobs, 5 new." after a search, with a way to see them. */
function SearchResult({ result }: { result: SyncJobsResult }) {
  const t = useTranslations('Market');
  return (
    <View style={styles.result} accessibilityLiveRegion="polite">
      <Text style={s.text}>{t('found', { fetched: result.fetched, created: result.created })}</Text>
      {result.warnings.map((warning) => (
        <Text key={warning} style={s.muted}>
          {warning}
        </Text>
      ))}
      {result.created > 0 && (
        <TipButton
          label={t('seeJobs')}
          tip={t('seeJobsTip')}
          onPress={() => {
            router.push('/');
          }}
        />
      )}
    </View>
  );
}

/** Paste a job ad's link: the app reads the ad and saves the job, like Share from a browser. */
function AddFromLink() {
  const t = useTranslations('Market');
  const [text, setText] = useState('');
  const [link, setLink] = useState<string | null>(null);
  if (link) {
    return (
      <ShareJob
        key={link}
        url={link}
        text={null}
        onDone={() => {
          setLink(null);
          setText('');
        }}
      />
    );
  }
  return (
    <View style={s.row}>
      <TextInput
        accessibilityLabel={t('linkLabel')}
        placeholder={t('linkPlaceholder')}
        placeholderTextColor={colors.muted}
        value={text}
        onChangeText={setText}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        style={[s.input, styles.grow]}
      />
      <TipButton
        label={t('linkAdd')}
        tip={t('linkAddTip')}
        lead={Link}
        tone="dark"
        disabled={!/^https?:\/\/\S+$/i.test(text.trim())}
        onPress={() => {
          setLink(text.trim());
        }}
      />
    </View>
  );
}

/**
 * The website's Job Market on the phone: job titles (with similar titles to add), skills and
 * places as chips, where to look, how new, then Search or Save search. Also: add one job from a
 * link, the search tips, and your saved searches in the Quick panel.
 */
export function MarketScreen() {
  const t = useTranslations('Market');
  const locale = useLocale();
  const errorText = useErrorText();
  const sync = useSyncJobs();
  const save = useSaveSearch();
  const [form, setForm] = useState<MarketForm>(DEFAULT_MARKET);
  const [name, setName] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const problem = marketProblem(form);
  const set = (patch: Partial<MarketForm>) => {
    setForm({ ...form, ...patch });
    setSaved(false);
  };
  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Card title={t('what')}>
        <ChipInput
          label={t('titles')}
          placeholder={t('titlesPlaceholder')}
          values={form.titles}
          max={MAX_TITLES}
          onChange={(titles) => {
            set({ titles });
          }}
        />
        <TitleIdeas
          titles={form.titles}
          onAdd={(title) => {
            set({ titles: [...form.titles, title] });
          }}
        />
        <ChipInput
          label={t('skills')}
          placeholder={t('skillsPlaceholder')}
          values={form.skills}
          onChange={(skills) => {
            set({ skills });
          }}
        />
        <Text style={s.muted}>{t('skillsNote')}</Text>
        <MenuPicker
          title={t('country')}
          tip={t('countryTip')}
          value={form.country}
          options={countriesIn(locale).map(([key, label]) => ({ key, label }))}
          onChange={(country) => {
            set({ country });
          }}
        />
        <ChipInput
          label={t('places')}
          placeholder={t('placesPlaceholder')}
          values={form.locations}
          onChange={(locations) => {
            set({ locations });
          }}
        />
      </Card>

      <Card title={t('where')}>
        <SourceList
          value={form.sources}
          onChange={(sources) => {
            set({ sources });
          }}
        />
        {form.sources.includes('COMPANY_BOARDS') && (
          <ChipInput
            label={t('boards')}
            placeholder={t('boardsPlaceholder')}
            values={form.boards}
            onChange={(boards) => {
              set({ boards });
            }}
          />
        )}
        <Text style={s.label}>{t('age')}</Text>
        <ChoiceChips
          options={AGE_STEPS}
          value={form.maxAgeDays as (typeof AGE_STEPS)[number]}
          label={(days) => t('ageDays', { days })}
          onPick={(maxAgeDays) => {
            set({ maxAgeDays });
          }}
        />
      </Card>

      <Card>
        {problem && <Text style={s.muted}>{t(`problems.${problem}`)}</Text>}
        <View style={s.row}>
          <TipButton
            label={sync.isPending ? t('searching') : t('search')}
            tip={t('searchTip')}
            lead={Search}
            tone="dark"
            disabled={problem !== null || sync.isPending}
            onPress={() => {
              sync.mutate(marketInput(form));
            }}
          />
          <TipButton
            label={t('save')}
            tip={t('saveTip')}
            lead={Save}
            disabled={problem !== null}
            onPress={() => {
              setName(name ?? form.titles.join(', '));
            }}
          />
        </View>
        {sync.data && <SearchResult result={sync.data} />}
        {sync.isError && (
          <Text accessibilityRole="alert" style={s.error}>
            {errorText(sync.error)}
          </Text>
        )}
        {name !== null && (
          <View style={s.row}>
            <TextInput
              accessibilityLabel={t('nameLabel')}
              value={name}
              onChangeText={setName}
              maxLength={80}
              style={[s.input, styles.grow]}
            />
            <TipButton
              label={t('saveConfirm')}
              tip={t('saveConfirmTip')}
              tone="dark"
              disabled={name.trim() === '' || save.isPending}
              onPress={() => {
                save.mutate(
                  { input: marketSavedInput(name, form) },
                  {
                    onSuccess: () => {
                      setName(null);
                      setSaved(true);
                    },
                  },
                );
              }}
            />
          </View>
        )}
        {saved && <Text style={s.text}>{t('saved')}</Text>}
        {save.isError && (
          <Text accessibilityRole="alert" style={s.error}>
            {errorText(save.error)}
          </Text>
        )}
        <TipButton
          label={t('savedSearches')}
          tip={t('savedSearchesTip')}
          lead={Bookmark}
          onPress={() => {
            router.push('/quick?panel=searches');
          }}
        />
      </Card>

      <Card title={t('linkTitle')}>
        <Text style={s.muted}>{t('linkIntro')}</Text>
        <AddFromLink />
      </Card>

      <SearchTipsCard />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 12, gap: 12 },
  grow: { flex: 1 },
  ideas: { gap: 6 },
  idea: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  result: { gap: 6 },
});
