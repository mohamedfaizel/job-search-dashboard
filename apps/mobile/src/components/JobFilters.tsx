import type { Workplace } from '@jobsearch/data';
import { adLanguageName, chipsOf, similarTitles, WORKPLACES } from '@jobsearch/data';
import type { LucideIcon } from 'lucide-react-native';
import {
  ArrowUpDown,
  Ban,
  Bookmark,
  CalendarDays,
  Check,
  ChevronDown,
  CircleCheck,
  EyeOff,
  Languages,
  Layers,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocale, useTranslations } from 'use-intl';
import type { JobView } from '../lib/jobActions';
import { JOB_VIEWS } from '../lib/jobActions';
import type { JobQuery } from '../lib/jobQuery';
import { countFilters, DEFAULT_QUERY, FIT_STEPS, POSTED_STEPS, SORTS } from '../lib/jobQuery';
import { colors } from '../lib/theme';
import { ChoiceChips } from './ChoiceChips';
import { chipStyles } from './find/chips';
import { Icon } from './Icon';
import { MenuPicker } from './ui/MenuPicker';
import { Sheet } from './ui/Sheet';
import { SquareButton } from './ui/SquareButton';
import { Tip } from './ui/Tip';
import { TipButton } from './ui/TipButton';

const VIEW_ICONS: Record<JobView, LucideIcon> = {
  all: Layers,
  new: Sparkles,
  saved: Bookmark,
  applied: CircleCheck,
  skipped: Ban,
  hidden: EyeOff,
};

/** The first choice in the Language sheet: every language again. */
const ANY_LANGUAGE = 'any';

const WORKPLACE_KEY = { REMOTE: 'remote', HYBRID: 'hybrid', ONSITE: 'onSite' } as const;

/**
 * Above the job list: the search box with Sort and Filters buttons, the status menu (All, New,
 * Bookmarked, Applied, Skipped, Hidden) and the filters that are on, as chips that wrap. Nothing
 * scrolls sideways.
 */
export function JobFilters({
  search,
  onSearch,
  titles = [],
  onTitles = () => undefined,
  view,
  onView,
  query,
  onQuery,
  extra,
}: {
  search: string;
  onSearch: (text: string) => void;
  /** Title chips: the list shows jobs that match any chip, or the words being typed. */
  titles?: string[];
  onTitles?: (titles: string[]) => void;
  view: JobView;
  onView: (view: JobView) => void;
  query: JobQuery;
  onQuery: (query: JobQuery) => void;
  /** More buttons at the end of the search row, like Share table. */
  extra?: ReactNode;
}) {
  const t = useTranslations('Filters');
  const tJobs = useTranslations('Jobs');
  const locale = useLocale();
  const [sheet, setSheet] = useState<'sort' | 'filters' | 'posted' | 'language' | null>(null);
  const filters = countFilters(query);
  const close = () => {
    setSheet(null);
  };
  const set = (patch: Partial<JobQuery>) => {
    onQuery({ ...query, ...patch });
  };
  const toggleWorkplace = (place: Workplace) => {
    set({
      workplaces: query.workplaces.includes(place)
        ? query.workplaces.filter((p) => p !== place)
        : [...query.workplaces, place],
    });
  };
  // A comma or the keyboard's search key turns the typed words into title chips.
  const addTitles = (text: string) => {
    onTitles(chipsOf([...titles, ...chipsOf(text)].join(',')));
    onSearch('');
  };
  const ideas = titles.length ? similarTitles(titles).slice(0, 4) : [];
  const fitLabel = (fit: number | null) => (fit === null ? t('any') : t('fitAtLeast', { fit }));
  const languageNames = query.languages.map((code) => adLanguageName(code, locale)).join(', ');
  const postedLabel = (days: number | null) =>
    days === null ? t('anyTime') : t('postedDays', { days });

  const active = [
    ...(query.minFit === null
      ? []
      : [
          {
            key: 'fit',
            label: fitLabel(query.minFit),
            clear: () => {
              set({ minFit: null });
            },
          },
        ]),
    ...query.workplaces.map((place) => ({
      key: place,
      label: tJobs(WORKPLACE_KEY[place]),
      clear: () => {
        toggleWorkplace(place);
      },
    })),
  ];

  return (
    <View style={styles.wrap}>
      <View style={styles.searchRow}>
        <View style={styles.search}>
          <Icon icon={Search} size="sm" color={colors.muted} />
          <TextInput
            accessibilityLabel={t('search')}
            accessibilityHint={t('searchTip')}
            placeholder={t('search')}
            placeholderTextColor={colors.muted}
            value={search}
            onChangeText={(text) => {
              if (text.includes(',')) addTitles(text);
              else onSearch(text);
            }}
            onSubmitEditing={() => {
              if (search.trim()) addTitles(search);
            }}
            returnKeyType="search"
            autoCorrect={false}
            style={styles.input}
          />
        </View>
        <SquareButton
          icon={ArrowUpDown}
          label={t('sortButton', { sort: t(`sorts.${query.sort}`) })}
          tip={t('sortTip')}
          onPress={() => {
            setSheet('sort');
          }}
        />
        <SquareButton
          icon={SlidersHorizontal}
          label={t('filtersButton', { count: filters })}
          tip={t('filtersTip')}
          count={filters}
          onPress={() => {
            setSheet('filters');
          }}
        />
        {extra}
      </View>
      {titles.length > 0 && (
        <View style={chipStyles.chips}>
          {titles.map((title) => (
            <Pressable
              key={title}
              accessibilityRole="button"
              accessibilityLabel={t('removeTitle', { title })}
              onPress={() => {
                onTitles(titles.filter((value) => value !== title));
              }}
              style={[chipStyles.chip, chipStyles.chipOn, styles.activeChip]}
            >
              <Text style={[chipStyles.chipText, chipStyles.chipTextOn]}>{title}</Text>
              <Icon icon={X} size="xs" color={colors.gold} />
            </Pressable>
          ))}
          {ideas.length > 0 && (
            <Tip text={t('addSimilarTip', { titles: ideas.join(', ') })}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('addSimilar')}
                onPress={() => {
                  onTitles([...titles, ...ideas]);
                }}
                style={[chipStyles.chip, styles.activeChip]}
              >
                <Icon icon={Sparkles} size="xs" color={colors.text} />
                <Text style={chipStyles.chipText}>{t('addSimilar')}</Text>
              </Pressable>
            </Tip>
          )}
        </View>
      )}
      {/* "Showing: last 3 days ▾" first, like the website: no ✕, Any time is in the list. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('showing', { when: postedLabel(query.postedDays) })}
        onPress={() => {
          setSheet('posted');
        }}
        style={[chipStyles.chip, styles.showing, query.postedDays !== null && styles.showingOn]}
      >
        <Icon icon={CalendarDays} size="xs" color={colors.text} />
        <Text style={[chipStyles.chipText, styles.showingText]}>
          {t('showing', { when: postedLabel(query.postedDays) })}
        </Text>
        <Icon icon={ChevronDown} size="xs" color={colors.text} />
      </Pressable>
      {/* "Language: English, German ▾" while Find jobs picked languages; Any language in its list. */}
      {query.languages.length > 0 && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('language', { names: languageNames })}
          onPress={() => {
            setSheet('language');
          }}
          style={[chipStyles.chip, styles.showing, styles.showingOn]}
        >
          <Icon icon={Languages} size="xs" color={colors.text} />
          <Text style={[chipStyles.chipText, styles.showingText]}>
            {t('language', { names: languageNames })}
          </Text>
          <Icon icon={ChevronDown} size="xs" color={colors.text} />
        </Pressable>
      )}
      <MenuPicker
        title={t('menu')}
        tip={t('menuTip')}
        value={view}
        options={JOB_VIEWS.map((key) => ({ key, label: t(key), icon: VIEW_ICONS[key] }))}
        onChange={onView}
      />
      {active.length > 0 && (
        <View style={chipStyles.chips}>
          {active.map((chip) => (
            <Pressable
              key={chip.key}
              accessibilityRole="button"
              accessibilityLabel={t('remove', { filter: chip.label })}
              onPress={chip.clear}
              style={[chipStyles.chip, styles.activeChip]}
            >
              <Text style={chipStyles.chipText}>{chip.label}</Text>
              <Icon icon={X} size="xs" color={colors.muted} />
            </Pressable>
          ))}
        </View>
      )}

      <Sheet open={sheet === 'posted'} title={t('posted')} onClose={close}>
        <ChoiceChips
          options={POSTED_STEPS}
          value={query.postedDays as (typeof POSTED_STEPS)[number]}
          label={postedLabel}
          onPick={(postedDays) => {
            set({ postedDays });
            close();
          }}
        />
      </Sheet>

      <Sheet open={sheet === 'language'} title={t('languageTitle')} onClose={close}>
        {[ANY_LANGUAGE, ...query.languages].map((code) => {
          const on = code !== ANY_LANGUAGE;
          const label = on ? adLanguageName(code, locale) : t('anyLanguage');
          return (
            <Pressable
              key={code}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={label}
              onPress={() => {
                // Any language shows all again; a ticked language comes off.
                set({
                  languages: on ? query.languages.filter((picked) => picked !== code) : [],
                });
                close();
              }}
              style={styles.languageRow}
            >
              <View style={styles.languageTick}>
                {on && <Icon icon={Check} size="xs" color={colors.text} />}
              </View>
              <Text style={chipStyles.chipText}>{label}</Text>
            </Pressable>
          );
        })}
      </Sheet>

      <Sheet open={sheet === 'sort'} title={t('sortTitle')} onClose={close}>
        <ChoiceChips
          options={SORTS}
          value={query.sort}
          label={(key) => t(`sorts.${key}`)}
          onPick={(sort) => {
            set({ sort });
            close();
          }}
        />
      </Sheet>

      <Sheet open={sheet === 'filters'} title={t('filtersTitle')} onClose={close}>
        <View style={styles.sheetBody}>
          <Text style={styles.label}>{t('fit')}</Text>
          <ChoiceChips
            options={FIT_STEPS}
            value={query.minFit as (typeof FIT_STEPS)[number]}
            label={fitLabel}
            onPick={(minFit) => {
              set({ minFit });
            }}
          />
          <Text style={styles.label}>{t('workplace')}</Text>
          <View style={chipStyles.chips}>
            {WORKPLACES.map((place) => {
              const on = query.workplaces.includes(place);
              return (
                <Pressable
                  key={place}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() => {
                    toggleWorkplace(place);
                  }}
                  style={[chipStyles.chip, on && chipStyles.chipOn]}
                >
                  <Text style={[chipStyles.chipText, on && chipStyles.chipTextOn]}>
                    {tJobs(WORKPLACE_KEY[place])}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.sheetButtons}>
            <TipButton
              label={t('clear')}
              tip={t('clearTip')}
              disabled={filters === 0}
              onPress={() => {
                onQuery({ ...DEFAULT_QUERY, sort: query.sort });
              }}
            />
            <TipButton label={t('done')} tip={t('doneTip')} tone="dark" onPress={close} />
          </View>
          <Text style={styles.note}>{t('webMore')}</Text>
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    paddingHorizontal: 10,
  },
  input: { flex: 1, minHeight: 42, fontSize: 15, color: colors.text },
  activeChip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  showing: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  showingOn: { borderColor: colors.gold, backgroundColor: colors.orangeBg },
  showingText: { fontWeight: '600' },
  languageRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  languageTick: { width: 18, alignItems: 'center' },
  sheetBody: { gap: 8, paddingBottom: 8 },
  label: { fontSize: 13, fontWeight: '700', color: colors.text, marginTop: 6 },
  sheetButtons: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end', marginTop: 8 },
  note: { fontSize: 12, color: colors.muted },
});
