import type { ImportSource, SyncJobsInput, SyncJobsResult } from '@jobsearch/data';
import {
  addMore,
  findRows,
  JSEARCH_ONE_COUNTRY_WARNING,
  keySkip,
  moreCount,
  moreInput,
  moreSources,
  NEARBY_ONLY_WARNING,
  THEJOBSAPI_ONLY_WARNING,
  useSyncJobs,
} from '@jobsearch/data';
import { router } from 'expo-router';
import { Check, ChevronDown, Download, Search, X } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { Icon } from '../Icon';
import { Tip } from '../ui/Tip';
import { TipButton } from '../ui/TipButton';
import { FindSheet } from './FindSheet';

/**
 * The result of a search, floating at the top over the job list, so the list never moves. One
 * row per board with its new jobs, a board whose key needs fixing, and one "Get more jobs".
 */
function FindAlert({
  result,
  last,
  busy,
  onMore,
  onFold,
  onClose,
}: {
  result: SyncJobsResult;
  last: SyncJobsInput;
  busy: boolean;
  onMore: (sources: ImportSource[]) => void;
  onFold: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('Market');
  const tSource = useTranslations('Find.sources');
  const errors = useTranslations('Errors');
  const rows = findRows(result, last);
  const more = moreSources(result, last);
  const count = moreCount(last);
  const warningText = (warning: string) =>
    warning === NEARBY_ONLY_WARNING
      ? t('nearbyOnly')
      : warning === THEJOBSAPI_ONLY_WARNING
        ? t('theJobsApiOnly')
        : warning === JSEARCH_ONE_COUNTRY_WARNING
          ? t('jsearchOneCountry')
          : warning;
  const none = result.created === 0 && result.fetched === 0;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onFold}>
      {/* A tap beside the alert folds it into the small pill in the header. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('alertPill', { count: result.created })}
        style={styles.backdrop}
        onPress={onFold}
      />
      <View style={styles.alert} accessibilityLiveRegion="polite">
        <View style={styles.head}>
          <Text style={styles.title}>{t('alertTitle', { count: result.created })}</Text>
          {/* No tooltip: everyone knows the ✕. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('closeResult')}
            onPress={onClose}
            hitSlop={10}
          >
            <Icon icon={X} size="sm" color={colors.text} />
          </Pressable>
        </View>
        {rows.map((row) => (
          <View key={row.source} style={styles.row}>
            {row.skipped ? (
              <>
                <Text style={[styles.rowText, styles.warn]}>
                  {tSource(row.source)}:{' '}
                  {errors.has(row.skipped)
                    ? errors(row.skipped, { source: tSource(row.source) })
                    : row.skipped}
                </Text>
                {keySkip(row.skipped) && (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => {
                      onFold();
                      router.push('/settings');
                    }}
                  >
                    <Text style={styles.fix}>{t('alertFix')}</Text>
                  </Pressable>
                )}
              </>
            ) : (
              <>
                <Text style={styles.rowText}>{tSource(row.source)}</Text>
                <Text style={styles.count}>+{row.created}</Text>
              </>
            )}
          </View>
        ))}
        {none && <Text style={styles.note}>{t('alertNone')}</Text>}
        {result.warnings.map((warning) => (
          <Text key={warning} style={styles.note}>
            {warningText(warning)}
          </Text>
        ))}
        {more.length > 0 && (
          <TipButton
            label={busy ? t('moreLoading') : t('moreAll')}
            tip={[
              t('moreAllTip', { count }),
              ...(more.includes('JOBHUNTER') ? [t('moreCredits', { count })] : []),
            ].join(' · ')}
            lead={Download}
            tone="dark"
            disabled={busy}
            onPress={() => {
              onMore(more);
            }}
          />
        )}
      </View>
    </Modal>
  );
}

/**
 * The search line in My Jobs' black bar. Tapping it opens Find jobs from the bottom. After a
 * search the result floats over the list; a tap beside it folds it into a small pill here.
 */
export function FindPill() {
  const t = useTranslations('Market');
  const [open, setOpen] = useState(false);
  const sync = useSyncJobs();
  const [found, setFound] = useState<{ result: SyncJobsResult; last: SyncJobsInput } | null>(null);
  const [showAlert, setShowAlert] = useState(false);
  const [busy, setBusy] = useState(false);

  // "Get more jobs": the same search on every board that had more, one after the other.
  const more = async (sources: ImportSource[]) => {
    if (!found) return;
    setBusy(true);
    let total = found.result;
    try {
      for (const source of sources) {
        const next = await sync.mutateAsync(moreInput(found.last, source));
        total = addMore(total, source, next);
        setFound({ result: total, last: found.last });
      }
    } catch {
      // What came in before the error stays in the alert.
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.line}>
      <Tip text={t('pillTip')}>
        <Pressable
          accessibilityRole="search"
          accessibilityLabel={t('sheetTitle')}
          onPress={() => {
            setOpen(true);
          }}
          style={styles.pill}
        >
          <Icon icon={Search} size="sm" color={colors.gold} />
          <Text style={styles.text} numberOfLines={1}>
            {t('pill')}
          </Text>
        </Pressable>
      </Tip>
      {found && !showAlert && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('alertOpen', {
            what: t('alertPill', { count: found.result.created }),
          })}
          onPress={() => {
            setShowAlert(true);
          }}
          style={styles.newPill}
        >
          <Icon icon={Check} size="xs" color={colors.black} />
          <Text style={styles.newText}>{t('alertPill', { count: found.result.created })}</Text>
          <Icon icon={ChevronDown} size="xs" color={colors.black} />
        </Pressable>
      )}
      <FindSheet
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        onFound={(result, last) => {
          setFound({ result, last });
          setShowAlert(true);
        }}
      />
      {found && showAlert && (
        <FindAlert
          result={found.result}
          last={found.last}
          busy={busy}
          onMore={(sources) => {
            void more(sources);
          }}
          onFold={() => {
            setShowAlert(false);
          }}
          onClose={() => {
            setShowAlert(false);
            setFound(null);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    minWidth: 150,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#444444',
    backgroundColor: '#222222',
  },
  text: { color: '#BBBBBB', fontSize: 14 },
  newPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 2,
    borderColor: colors.gold,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.white,
  },
  newText: { fontSize: 13, fontWeight: '700', color: colors.black },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.2)' },
  alert: {
    position: 'absolute',
    top: 96,
    left: 12,
    right: 12,
    gap: 6,
    backgroundColor: colors.white,
    borderTopWidth: 4,
    borderTopColor: colors.gold,
    borderRadius: 12,
    padding: 12,
    elevation: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  rowText: { flex: 1, fontSize: 14, color: colors.text },
  warn: { color: colors.orange },
  fix: { fontSize: 14, fontWeight: '600', color: colors.text, textDecorationLine: 'underline' },
  count: { fontSize: 14, fontWeight: '700', color: colors.text },
  note: { fontSize: 12, color: colors.muted },
});
