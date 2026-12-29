import type { Job } from '@jobsearch/data';
import {
  searchOf,
  setFilterValues,
  setPostedWithinDays,
  useAppDispatch,
  useAppSelector,
  useJobsPage,
  useJobsVisit,
} from '@jobsearch/data';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import type { JobView } from '../lib/jobActions';
import { bookmarkState, filterFor, isHiddenView, useJobActions } from '../lib/jobActions';
import type { JobQuery } from '../lib/jobQuery';
import { countFilters, DEFAULT_QUERY, sortFor, withQuery } from '../lib/jobQuery';
import { colors } from '../lib/theme';
import { useErrorText } from '../lib/useErrorText';
import { ExportButton } from './ExportButton';
import { JobFilters } from './JobFilters';
import { JobRow } from './JobRow';
import { SwipeRow } from './SwipeRow';

/** No language picked: the same empty list each time, so nothing re-renders for it. */
const NO_LANGUAGES: string[] = [];

/** How many jobs one scroll to the end adds. */
export const PAGE_SIZE = 30;

/** Waits this long after your last key before searching, so typing stays smooth. */
export const SEARCH_DELAY_MS = 300;

/** The text, once it stopped changing for `ms`. */
function useSettled(text: string, ms: number): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(text);
    }, ms);
    return () => {
      clearTimeout(timer);
    };
  }, [text, ms]);
  return settled;
}

/**
 * Your jobs, newest first unless you sort them, with their Fit %. Search, Sort, Filters and the
 * status menu at the top; swipe a job
 * right to bookmark it and left to hide it. Pull down to refresh; scrolling to the end shows
 * more. Jobs added since your last visit (here or on the website) are New.
 */
export function JobList() {
  const t = useTranslations('Jobs');
  const tRow = useTranslations('Row');
  const errorText = useErrorText();
  const [size, setSize] = useState(PAGE_SIZE);
  const [search, setSearch] = useState('');
  const [titles, setTitles] = useState<string[]>([]);
  const [view, setView] = useState<JobView>('all');
  const [picked, setQuery] = useState<JobQuery>(DEFAULT_QUERY);
  // "Showing" lives in the shared store: Find jobs sets it to the search's Posted days.
  const dispatch = useAppDispatch();
  const postedDays = useAppSelector((state) => state.jobsTable.postedWithinDays);
  const languages = useAppSelector((state) => state.jobsTable.filters.languages) ?? NO_LANGUAGES;
  const query: JobQuery = { ...picked, postedDays, languages };
  // Title chips and the words being typed go to the API as one comma list: any of them matches.
  const words = useSettled(searchOf([...titles, search]), SEARCH_DELAY_MS);
  const visit = useJobsVisit();
  const since = visit.data ?? null;
  const filter = withQuery(filterFor(view, words, since), query);
  const sort = sortFor(query);
  const jobs = useJobsPage({
    ...(Object.keys(filter).length > 0 && { filter }),
    page: 1,
    pageSize: size,
    sort,
  });
  const actions = useJobActions();
  const items = jobs.data?.items ?? [];
  const total = jobs.data?.total ?? 0;
  const back = isHiddenView(view);

  const renderJob = (job: Job) => {
    const { saved, tracked } = bookmarkState(job);
    const right = back || tracked ? null : tRow(saved ? 'unbookmark' : 'bookmark');
    const left = tRow(back ? 'bringBack' : 'hide');
    const bookmark = () => {
      actions.toggleBookmark(job);
    };
    const hide = () => {
      actions.setHidden(job, !back);
    };
    return (
      <SwipeRow rightLabel={right} leftLabel={left} onRight={bookmark} onLeft={hide}>
        <JobRow
          job={job}
          isNew={since !== null && job.createdAt > since}
          actions={[
            ...(right ? [{ name: 'bookmark', label: right, run: bookmark }] : []),
            { name: 'hide', label: left, run: hide },
          ]}
        />
      </SwipeRow>
    );
  };

  return (
    <FlatList
      testID="job-list"
      data={items}
      keyExtractor={(job) => job.id}
      renderItem={({ item }) => renderJob(item)}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={jobs.isRefetching}
          onRefresh={() => {
            void jobs.refetch();
          }}
        />
      }
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (items.length < total && !jobs.isFetching) setSize((s) => s + PAGE_SIZE);
      }}
      ListHeaderComponent={
        <View style={styles.header}>
          <JobFilters
            search={search}
            onSearch={(text) => {
              setSearch(text);
              setSize(PAGE_SIZE);
            }}
            titles={titles}
            onTitles={(next) => {
              setTitles(next);
              setSize(PAGE_SIZE);
            }}
            view={view}
            onView={(next) => {
              setView(next);
              setSize(PAGE_SIZE);
            }}
            query={query}
            onQuery={(next) => {
              setQuery(next);
              if (next.postedDays !== postedDays) dispatch(setPostedWithinDays(next.postedDays));
              if (next.languages !== languages)
                dispatch(setFilterValues({ key: 'languages', values: next.languages }));
              setSize(PAGE_SIZE);
            }}
            extra={<ExportButton filter={filter} sort={sort} />}
          />
          {jobs.isPending ? (
            <ActivityIndicator color={colors.black} accessibilityLabel={t('loading')} />
          ) : (
            <Text style={styles.count}>
              {t('count', { count: total })} · {tRow('swipeHint')}
            </Text>
          )}
          {jobs.isError && (
            <Text accessibilityRole="alert" style={styles.error}>
              {errorText(jobs.error)}
            </Text>
          )}
          {actions.error && (
            <Text accessibilityRole="alert" style={styles.error}>
              {errorText(actions.error)}
            </Text>
          )}
        </View>
      }
      ListEmptyComponent={
        jobs.isError || jobs.isPending ? undefined : (
          <Text style={styles.empty}>
            {view === 'all' && !words.trim() && countFilters(query) === 0
              ? t('empty')
              : t('emptyFilter')}
          </Text>
        )
      }
      ListFooterComponent={
        items.length < total ? (
          <ActivityIndicator style={styles.more} color={colors.black} />
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  count: { fontSize: 13, color: colors.muted },
  error: { fontSize: 14, color: colors.redText },
  empty: { padding: 24, textAlign: 'center', color: colors.muted, fontSize: 15 },
  more: { padding: 16 },
});
