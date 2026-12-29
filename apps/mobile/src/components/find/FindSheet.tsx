import type {
  ApiKeyKind,
  CatalogGroup,
  EmploymentType,
  FindForm,
  KeyedBoard,
  SavedSearch,
  SyncJobsInput,
  SyncJobsResult,
} from '@jobsearch/data';
import {
  AD_LANGUAGES,
  adLanguageName,
  CATALOG_GROUPS,
  COMPANY_CATALOG,
  countryName,
  EMPLOYMENT_TYPES,
  emptyFind,
  FIND_DAY_STEPS,
  FIND_FIRST_DAYS,
  findCountries,
  findInput,
  findProblem,
  findSavedInput,
  findSources,
  getErrorCode,
  keyedBoards,
  MAX_TITLES,
  NO_BOARD_FOR_COUNTRY,
  profileLanguageCodes,
  savedSearchToFind,
  setFilterValues,
  setPostedWithinDays,
  useAppDispatch,
  useMyApiKeys,
  useMyProfile,
  useSavedSearches,
  useSaveSearch,
  useSetApiKeyPaused,
  useSourceStatus,
  useSyncJobs,
  useSyncRuns,
} from '@jobsearch/data';
import {
  Check,
  ChevronDown,
  Link,
  Plus,
  Save,
  Search,
  SlidersHorizontal,
} from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useLocale, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { ChoiceChips } from '../ChoiceChips';
import { Icon } from '../Icon';
import { tabStyles as s } from '../job/parts';
import { ChipInput } from '../market/ChipInput';
import { KeyRow } from '../settings/KeysCard';
import { ShareJob } from '../ShareJob';
import { Sheet } from '../ui/Sheet';
import { Tip } from '../ui/Tip';
import { TipButton } from '../ui/TipButton';
import { chipStyles } from './chips';

type FindTab = 'filters' | 'company' | 'manual' | 'extend';
const TABS: readonly FindTab[] = ['filters', 'company', 'manual', 'extend'];
const REMOTE = 'remote';
/** The Language list's first line: nothing ticked means every language. */
const ANY_LANGUAGE = 'any';

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** One line of a tick list. */
function TickRow({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.tick}
    >
      <View style={[styles.box, on && styles.boxOn]}>
        {on && <Icon icon={Check} size="xs" color={colors.gold} />}
      </View>
      <Text style={s.text}>{label}</Text>
    </Pressable>
  );
}

/**
 * A button like the website's dropdowns ("Country: Germany · Berlin ▾"). Tapping it opens the
 * tick list right below it, with anything else (the City box) under the list.
 */
function Dropdown({
  label,
  summary,
  children,
}: {
  label: string;
  summary: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.dropdown}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${summary}`}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setOpen(!open);
        }}
        style={[s.input, styles.dropButton]}
      >
        <Text style={[s.text, styles.grow]}>{summary}</Text>
        <Icon icon={ChevronDown} size="sm" color={colors.muted} />
      </Pressable>
      {open && <View style={styles.dropList}>{children}</View>}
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

/** The job boards that need your own key; the others always run, so they are not listed. */
function ExtendBoards({ boards }: { boards: readonly KeyedBoard[] }) {
  const t = useTranslations('Market');
  const keys = useMyApiKeys().data ?? [];
  const pause = useSetApiKeyPaused();
  return (
    <View style={styles.section}>
      <Text style={s.muted}>{t('extendIntro')}</Text>
      {boards.map((board) => {
        const kind = board.source as ApiKeyKind;
        const saved = keys.find((key) => key.kind === kind) ?? null;
        return (
          <View key={board.source}>
            <KeyRow kind={kind} saved={saved} />
            {board.status === 'mine' && (
              <View style={s.row}>
                <Text style={[s.label, styles.grow]}>{t('useBoard')}</Text>
                <Switch
                  accessibilityLabel={t('switchLabel', { name: t(`boardNames.${kind}`) })}
                  accessibilityHint={t('switchTip')}
                  value={!board.paused}
                  disabled={pause.isPending}
                  onValueChange={(on) => {
                    pause.mutate({ kind, paused: !on });
                  }}
                  trackColor={{ true: colors.black, false: colors.line }}
                  thumbColor={board.paused ? colors.white : colors.gold}
                />
              </View>
            )}
            {board.status === 'shared' && <Text style={s.muted}>{t('lent')}</Text>}
          </View>
        );
      })}
    </View>
  );
}

/** Tick companies whose career pages the search reads, or add a link to one. */
function CompanyTab({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const t = useTranslations('Market');
  const [group, setGroup] = useState<CatalogGroup>('germany');
  return (
    <View style={styles.section}>
      <Text style={s.muted}>{t('companyIntro')}</Text>
      <ChoiceChips
        options={CATALOG_GROUPS}
        value={group}
        label={(g) => t(`groups.${g}`)}
        onPick={setGroup}
      />
      <View style={chipStyles.chips}>
        {COMPANY_CATALOG.filter((c) => c.group === group).map((c) => {
          const on = value.includes(c.board);
          return (
            <Pressable
              key={c.board}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={c.name}
              onPress={() => {
                onChange(toggle(value, c.board));
              }}
              style={[chipStyles.chip, on && chipStyles.chipOn]}
            >
              <Text style={[chipStyles.chipText, on && chipStyles.chipTextOn]}>{c.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <ChipInput
        label={t('companyMore')}
        placeholder={t('boardsPlaceholder')}
        values={value.filter((b) => !COMPANY_CATALOG.some((c) => c.board === b))}
        onChange={(typed) => {
          onChange([...value.filter((b) => COMPANY_CATALOG.some((c) => c.board === b)), ...typed]);
        }}
      />
    </View>
  );
}

/**
 * The phone's Find jobs, opened from the search line on My Jobs: the same as the website's
 * search line. "Advanced" opens More search options with its tabs. After a search the sheet
 * closes and `onFound` gets the result, which floats over the job list.
 */
export function FindSheet({
  open,
  onClose,
  onFound,
}: {
  open: boolean;
  onClose: () => void;
  onFound: (result: SyncJobsResult, input: SyncJobsInput) => void;
}) {
  const t = useTranslations('Market');
  const locale = useLocale();
  const errorText = useErrorText();
  const status = useSourceStatus();
  const boards = keyedBoards(status.status, status.keys);
  const runs = useSyncRuns(1);
  const firstSearch = runs.isSuccess && runs.data.length === 0;
  const profile = useMyProfile().data;
  const searches = useSavedSearches().data ?? [];
  const sync = useSyncJobs();
  const save = useSaveSearch();
  const [form, setForm] = useState<FindForm>(() => emptyFind(false));
  const [companies, setCompanies] = useState<string[]>([]);
  const [loaded, setLoaded] = useState<SavedSearch | null>(null);
  const [tab, setTab] = useState<FindTab>('filters');
  const [countryQuery, setCountryQuery] = useState('');
  const [name, setName] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const dispatch = useAppDispatch();
  const run = (input: SyncJobsInput) => {
    sync.mutate(input, {
      onSuccess: (result) => {
        // The list shows the same days the search looked at, so old jobs don't mix in.
        dispatch(setPostedWithinDays(input.maxAgeDays ?? null));
        dispatch(setFilterValues({ key: 'languages', values: input.languages ?? [] }));
        setAdvanced(false);
        onClose();
        onFound(result, input);
      },
    });
  };
  // Once each, while rendering: the profile's job titles fill an empty search (not its skills:
  // those tune your resume), and the first search looks back a week.
  const [filled, setFilled] = useState(false);
  if (!filled && profile) {
    setFilled(true);
    if (!form.titles.length) {
      setForm((f) => ({ ...f, titles: profile.targetRoles }));
    }
  }
  const [daysChecked, setDaysChecked] = useState(false);
  if (!daysChecked && runs.isSuccess) {
    setDaysChecked(true);
    if (firstSearch) setForm((f) => ({ ...f, maxAgeDays: FIND_FIRST_DAYS }));
  }
  const set = <K extends keyof FindForm>(key: K, value: FindForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  };
  const load = (search: SavedSearch) => {
    const found = savedSearchToFind(search);
    setForm(found.form);
    setCompanies(found.boards);
    setLoaded(search);
  };

  const problem = findProblem(form);
  const sources = findSources(boards);
  const companyBoards = tab === 'company' && advanced ? companies : [];
  const oneCountry = form.countries.length === 1;
  const countrySummary =
    form.countries.length === 0
      ? t('countryAll')
      : oneCountry
        ? [countryName(form.countries[0] ?? '', locale), form.city.trim()]
            .filter(Boolean)
            .join(' · ')
        : t('countryCount', { count: form.countries.length });
  // The common countries first, then every other country A to Z. Typing narrows the list.
  const countryList = findCountries(locale, countryQuery, form.countries);
  const types = [...form.jobTypes, ...(form.remote ? [REMOTE] : [])];
  const typeName = (type: string) => (type === REMOTE ? t('remote') : t(`jobTypes.${type}`));
  const typeSummary =
    types.length === 0
      ? t('jobTypeAny')
      : types.length === 1
        ? typeName(types[0] ?? '')
        : t('jobTypeCount', { count: types.length });

  // Language of the ad: any, then your profile's languages, then the others.
  const mine = profileLanguageCodes(profile?.languages ?? []);
  const languageOptions: (readonly [string, string])[] = [
    [ANY_LANGUAGE, t('languageAny')],
    ...[...mine, ...AD_LANGUAGES.filter((code) => !mine.includes(code))].map(
      (code) => [code, adLanguageName(code, locale)] as const,
    ),
  ];
  const languageSummary =
    form.languages.length === 0
      ? t('languageAny')
      : form.languages.map((code) => adLanguageName(code, locale)).join(', ');
  // Filters on behind Advanced, as a number on its button.
  const advancedCount = [
    form.minSalaryEur !== null,
    form.excludeTitles.length > 0,
    form.languages.length > 0,
  ].filter(Boolean).length;

  const findLabel =
    tab === 'company' && advanced ? t('searchCompanies', { count: companies.length }) : t('find');
  const findButton = (
    <TipButton
      label={sync.isPending ? t('searching') : findLabel}
      tip={t('findTip')}
      lead={Search}
      tone="gold"
      disabled={problem !== null || sync.isPending}
      onPress={() => {
        run(findInput(form, sources, companyBoards));
      }}
    />
  );

  return (
    <Sheet open={open} title={t('sheetTitle')} onClose={onClose}>
      <View style={styles.section}>
        {searches.length > 0 && (
          <View style={chipStyles.chips}>
            {searches.map((search) => (
              <Tip key={search.id} text={t('loadTip')}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={search.name}
                  accessibilityState={{ selected: loaded?.id === search.id }}
                  onPress={() => {
                    load(search);
                  }}
                  style={[chipStyles.chip, loaded?.id === search.id && chipStyles.chipOn]}
                >
                  <Text
                    style={[chipStyles.chipText, loaded?.id === search.id && chipStyles.chipTextOn]}
                  >
                    {search.name}
                  </Text>
                </Pressable>
              </Tip>
            ))}
          </View>
        )}
        <ChipInput
          label={t('titles')}
          placeholder={t('titlesPlaceholder')}
          values={form.titles}
          max={MAX_TITLES}
          onChange={(titles) => {
            set('titles', titles);
          }}
        />
        <ChipInput
          label={t('skills')}
          placeholder={t('skillsPlaceholder')}
          values={form.skills}
          onChange={(skills) => {
            set('skills', skills);
          }}
        />
        <Dropdown label={t('country')} summary={countrySummary}>
          <TextInput
            accessibilityLabel={t('countrySearch')}
            placeholder={t('countrySearch')}
            placeholderTextColor={colors.muted}
            value={countryQuery}
            onChangeText={setCountryQuery}
            style={s.input}
          />
          <TickRow
            label={t('countryAll')}
            on={form.countries.length === 0}
            onPress={() => {
              set('countries', []);
            }}
          />
          {(
            [
              [t('countriesCommon'), countryList.top],
              [t('countriesAll'), countryList.rest],
            ] as const
          ).map(([heading, list]) =>
            list.length === 0 ? null : (
              <View key={heading}>
                <Text style={s.label}>{heading}</Text>
                {list.map(([code, label]) => (
                  <TickRow
                    key={code}
                    label={label}
                    on={form.countries.includes(code)}
                    onPress={() => {
                      set('countries', toggle(form.countries, code));
                    }}
                  />
                ))}
              </View>
            ),
          )}
          <Text style={s.label}>{t('city')}</Text>
          <TextInput
            accessibilityLabel={t('city')}
            placeholder={oneCountry ? t('cityPlaceholder') : t('cityOff')}
            placeholderTextColor={colors.muted}
            editable={oneCountry}
            value={oneCountry ? form.city : ''}
            onChangeText={(city) => {
              set('city', city);
            }}
            style={[s.input, !oneCountry && styles.off]}
          />
        </Dropdown>
        <Text style={s.label}>{t('age')}</Text>
        <ChoiceChips
          options={FIND_DAY_STEPS}
          value={form.maxAgeDays as (typeof FIND_DAY_STEPS)[number]}
          label={(days) => t('ageDays', { days })}
          onPick={(days) => {
            set('maxAgeDays', days);
          }}
        />
        <Dropdown label={t('jobType')} summary={typeSummary}>
          {[...EMPLOYMENT_TYPES, REMOTE].map((type) => (
            <TickRow
              key={type}
              label={typeName(type)}
              on={types.includes(type)}
              onPress={() => {
                if (type === REMOTE) set('remote', !form.remote);
                else set('jobTypes', toggle(form.jobTypes, type as EmploymentType));
              }}
            />
          ))}
        </Dropdown>

        <TipButton
          label={advancedCount ? t('advancedOn', { count: advancedCount }) : t('advanced')}
          tip={t('advancedTip')}
          lead={SlidersHorizontal}
          onPress={() => {
            setAdvanced(true);
          }}
        />

        {problem && <Text style={s.muted}>{t(`problems.${problem}`)}</Text>}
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
                const updating = loaded !== null && loaded.name === name.trim();
                save.mutate(
                  {
                    ...(updating ? { id: loaded.id } : {}),
                    input: findSavedInput(name, form, sources, companies),
                  },
                  {
                    onSuccess: (search) => {
                      setLoaded(search);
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
        <View style={s.row}>
          <TipButton
            label={t('save')}
            tip={t('saveTip')}
            lead={Save}
            disabled={problem !== null}
            onPress={() => {
              setName(name ?? loaded?.name ?? form.titles.join(', '));
            }}
          />
          {findButton}
        </View>
        {sync.isError && getErrorCode(sync.error)?.code === NO_BOARD_FOR_COUNTRY && (
          <View style={styles.noBoard} accessibilityRole="alert">
            <Text style={s.text}>
              <Text style={styles.bold}>{t('noBoard')}</Text> {t('nearbyOnly')}
            </Text>
            <TipButton
              label={t('noBoardAddKey')}
              tip={t('noBoardAddKeyTip')}
              lead={Plus}
              tone="gold"
              onPress={() => {
                setTab('extend');
                setAdvanced(true);
              }}
            />
          </View>
        )}
        {sync.isError && getErrorCode(sync.error)?.code !== NO_BOARD_FOR_COUNTRY && (
          <Text accessibilityRole="alert" style={s.error}>
            {errorText(sync.error)}
          </Text>
        )}
      </View>
      <Sheet
        open={advanced}
        title={t('moreOptions')}
        onClose={() => {
          setAdvanced(false);
        }}
      >
        <View style={styles.section}>
          <View style={styles.tabRow} accessibilityRole="tablist">
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {TABS.map((id) => {
                const on = tab === id;
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      setTab(id);
                    }}
                    style={[styles.tab, on && styles.tabOn]}
                  >
                    <Text style={[styles.tabText, on && styles.tabTextOn]}>{t(`tabs.${id}`)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
          {tab === 'filters' && (
            <View style={styles.section}>
              <Dropdown label={t('language')} summary={languageSummary}>
                {languageOptions.map(([code, label]) => (
                  <TickRow
                    key={code}
                    label={label}
                    on={
                      code === ANY_LANGUAGE
                        ? form.languages.length === 0
                        : form.languages.includes(code)
                    }
                    onPress={() => {
                      set('languages', code === ANY_LANGUAGE ? [] : toggle(form.languages, code));
                    }}
                  />
                ))}
              </Dropdown>
              <Text style={s.label}>{t('minSalary')}</Text>
              <TextInput
                accessibilityLabel={t('minSalary')}
                keyboardType="number-pad"
                value={form.minSalaryEur ? String(form.minSalaryEur) : ''}
                onChangeText={(text) => {
                  const value = Number(text.replace(/\D/g, ''));
                  set('minSalaryEur', value > 0 ? value : null);
                }}
                style={s.input}
              />
              <ChipInput
                label={t('leaveOut')}
                placeholder={t('leaveOutPlaceholder')}
                values={form.excludeTitles}
                onChange={(words) => {
                  set('excludeTitles', words);
                }}
              />
            </View>
          )}
          {tab === 'company' && <CompanyTab value={companies} onChange={setCompanies} />}
          {tab === 'manual' && (
            <View style={styles.section}>
              <Text style={s.muted}>{t('linkIntro')}</Text>
              <AddFromLink />
            </View>
          )}
          {tab === 'extend' && <ExtendBoards boards={boards} />}
          {(tab === 'filters' || tab === 'company') && findButton}
        </View>
      </Sheet>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10, paddingBottom: 8 },
  grow: { flex: 1 },
  bold: { fontWeight: '700' },
  noBoard: {
    gap: 8,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: 10,
    padding: 10,
    backgroundColor: '#FFF8D6',
  },
  dropdown: { gap: 6 },
  dropButton: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dropList: {
    gap: 4,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    padding: 10,
  },
  tick: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.black, borderColor: colors.black },
  off: { backgroundColor: colors.page },
  // Tabs in one row with a gold line under the open one; a long row scrolls sideways.
  tabRow: { borderBottomWidth: 1, borderBottomColor: colors.line },
  tab: {
    paddingVertical: 10,
    marginRight: 16,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  tabOn: { borderBottomColor: colors.gold },
  tabText: { fontSize: 14, color: colors.muted },
  tabTextOn: { color: colors.text, fontWeight: '700' },
});
