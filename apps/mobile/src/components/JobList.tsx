import type { Job } from '@jobsearch/data';
import { useJobsPage, useJobsVisit } from '@jobsearch/data';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import type { JobView } from '../lib/jobActions';
import { bookmarkState, filterFor, isHiddenView, useJobActions } from '../lib/jobActions';
import { colors } from '../lib/theme';
import { useErrorText } from '../lib/useErrorText';
import { JobFilters } from './JobFilters';
import { JobRow } from './JobRow';
import { SwipeRow } from './SwipeRow';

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
 * Your jobs, newest first, with their Fit %. Search and quick filters at the top; swipe a job
 * right to bookmark it and left to hide it. Pull down to refresh; scrolling to the end shows
 * more. Jobs added since your last visit (here or on the website) are New.
 */
export function JobList() {
  const t = useTranslations('Jobs');
  const tRow = useTranslations('Row');
  const errorText = useErrorText();
  const [size, setSize] = useState(PAGE_SIZE);
  const [search, setSearch] = useState('');
  const [view, setView] = useState<JobView>('all');
  const words = useSettled(search, SEARCH_DELAY_MS);
  const visit = useJobsVisit();
  const since = visit.data ?? null;
  const filter = filterFor(view, words, since);
  const jobs = useJobsPage({
    ...(Object.keys(filter).length > 0 && { filter }),
    page: 1,
    pageSize: size,
    sort: { field: 'POSTED_AT', direction: 'DESC' },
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
            view={view}
            onView={(next) => {
              setView(next);
              setSize(PAGE_SIZE);
            }}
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
            {view === 'all' && !words.trim() ? t('empty') : t('emptyFilter')}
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
