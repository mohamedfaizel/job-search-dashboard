import type {
  ExportFormat,
  ExportKind,
  JobFilterInput,
  JobSortInput,
  TableExport,
} from '@jobsearch/data';
import { base64Text, useExportJobs } from '@jobsearch/data';
import * as Clipboard from 'expo-clipboard';
import { ClipboardCopy, FileSpreadsheet, FileText, Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocale, useTranslations } from 'use-intl';
import { shareBase64 } from '../lib/files';
import { colors } from '../lib/theme';
import { useErrorText } from '../lib/useErrorText';
import { Sheet } from './ui/Sheet';
import { SquareButton } from './ui/SquareButton';
import { TipButton } from './ui/TipButton';

/** The columns a phone table file holds: the ones the website shows by default. */
export const PHONE_COLUMNS = ['scores', 'location', 'postedAt', 'workplace', 'status'];

/**
 * The Share table button: a sheet with Excel, CSV and Copy as table. The API makes the file of
 * the jobs you see (same search, filters and sort); the phone's share sheet sends it on.
 */
export function ExportButton({
  filter,
  sort,
  kind = 'MY_JOBS',
  columns = PHONE_COLUMNS,
}: {
  filter?: JobFilterInput;
  sort?: JobSortInput;
  kind?: ExportKind;
  columns?: string[];
}) {
  const t = useTranslations('Export');
  const errorText = useErrorText();
  const language = useLocale() === 'de' ? 'de' : 'en';
  const exporter = useExportJobs();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');

  // Copy as table goes to the clipboard; Excel and CSV go to the phone's share sheet.
  const deliver = async (format: ExportFormat, file: TableExport) => {
    const capped = file.capped ? ` ${t('capped')}` : '';
    if (format === 'TSV') {
      await Clipboard.setStringAsync(base64Text(file.base64));
      setNote(t('copied', { count: file.rows }) + capped);
      return;
    }
    await shareBase64(file.base64, file.fileName, file.mimeType, t('menu'));
    setNote(t('shared', { count: file.rows }) + capped);
  };

  const run = (format: ExportFormat) => {
    setNote('');
    exporter.mutate(
      { ...(filter && { filter }), ...(sort && { sort }), columns, format, kind, language },
      {
        onSuccess: (file) => {
          void deliver(format, file);
        },
      },
    );
  };

  return (
    <>
      <SquareButton
        icon={Share2}
        label={t('menu')}
        tip={t('menuTip')}
        onPress={() => {
          setNote('');
          setOpen(true);
        }}
      />
      <Sheet
        open={open}
        title={t('menu')}
        onClose={() => {
          setOpen(false);
        }}
      >
        <View style={styles.body}>
          <TipButton
            label={t('xlsx')}
            tip={t('xlsxTip')}
            lead={FileSpreadsheet}
            disabled={exporter.isPending}
            onPress={() => {
              run('XLSX');
            }}
          />
          <TipButton
            label={t('csv')}
            tip={t('csvTip')}
            lead={FileText}
            disabled={exporter.isPending}
            onPress={() => {
              run('CSV');
            }}
          />
          <TipButton
            label={t('copy')}
            tip={t('copyTip')}
            lead={ClipboardCopy}
            disabled={exporter.isPending}
            onPress={() => {
              run('TSV');
            }}
          />
          {exporter.isPending && <Text style={styles.note}>{t('making')}</Text>}
          {note !== '' && (
            <Text accessibilityLiveRegion="polite" style={styles.note}>
              {note}
            </Text>
          )}
          {exporter.isError && (
            <Text accessibilityRole="alert" style={styles.error}>
              {errorText(exporter.error)}
            </Text>
          )}
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: 8, paddingBottom: 8 },
  note: { fontSize: 13, color: colors.muted },
  error: { fontSize: 13, color: '#7F1D1D' },
});
