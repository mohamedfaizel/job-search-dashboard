import { Download, Maximize2, Share2, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Pdf from 'react-native-pdf';
import { useTranslations } from 'use-intl';
import { downloadPdfs } from '../../lib/downloads';
import { savePdf, sharePdf } from '../../lib/files';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { Icon, IconText } from '../Icon';
import { TipButton } from '../ui/TipButton';
import { Tip } from './Tip';

/**
 * A PDF from the API saved on the phone: its address once it is there, or the error. `version`
 * changes when the PDF does (a new style, a saved edit), which fetches it again.
 */
export function usePdfFile(url: string, name: string, version: string) {
  const [state, setState] = useState<{ uri: string | null; error: unknown }>({
    uri: null,
    error: null,
  });
  useEffect(() => {
    let live = true;
    savePdf(url, name, version).then(
      (uri) => {
        if (live) setState({ uri, error: null });
      },
      (error: unknown) => {
        if (live) setState({ uri: null, error });
      },
    );
    return () => {
      live = false;
    };
  }, [url, name, version]);
  return state;
}

/**
 * The real PDF, small, with its page count; "Full screen" opens it to swipe and pinch-zoom, and
 * "Save or share" hands it to the phone (Files, Drive, mail…). The same PDF the website shows.
 */
export function PdfPreview({
  url,
  name,
  version,
  title,
  download = false,
}: {
  url: string;
  /** The file name, e.g. "resume.pdf", as it is saved and shared. */
  name: string;
  version: string;
  /** What the PDF is, e.g. "Resume": the share sheet's title. */
  title: string;
  /** Show "Download" (into the folder you picked once) instead of "Save or share". */
  download?: boolean;
}) {
  const t = useTranslations('Pdf');
  const errorText = useErrorText();
  const file = usePdfFile(url, name, version);
  const [pages, setPages] = useState(0);
  const [full, setFull] = useState(false);
  const [saved, setSaved] = useState<'yes' | 'failed' | null>(null);
  if (file.error) {
    return (
      <Text accessibilityRole="alert" style={styles.error}>
        {errorText(file.error)}
      </Text>
    );
  }
  const uri = file.uri;
  if (!uri) return <ActivityIndicator color={colors.black} accessibilityLabel={t('loading')} />;
  return (
    <View style={styles.wrap}>
      <View style={styles.paper}>
        <Pdf
          source={{ uri }}
          singlePage
          style={styles.small}
          onLoadComplete={(count) => {
            setPages(count);
          }}
        />
      </View>
      <View style={styles.row}>
        <Text style={styles.muted}>{pages > 0 ? t('pages', { count: pages }) : ' '}</Text>
        <Tip text={t('fullTip')}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('full')}
            hitSlop={8}
            onPress={() => {
              setFull(true);
            }}
          >
            <IconText icon={Maximize2} style={styles.link}>
              {t('full')}
            </IconText>
          </Pressable>
        </Tip>
      </View>
      {download ? (
        <>
          <TipButton
            label={t('download', { title })}
            tip={t('downloadTip')}
            icon={Download}
            onPress={() => {
              downloadPdfs([{ url, name }]).then(
                (done) => {
                  setSaved(done ? 'yes' : null);
                },
                () => {
                  setSaved('failed');
                },
              );
            }}
          />
          {saved && (
            <Text accessibilityRole={saved === 'failed' ? 'alert' : 'text'} style={styles.muted}>
              {saved === 'yes' ? t('downloaded') : t('downloadFailed')}
            </Text>
          )}
        </>
      ) : (
        <TipButton
          label={t('share')}
          tip={t('shareTip')}
          tone="dark"
          lead={Share2}
          onPress={() => {
            void sharePdf(uri, title);
          }}
        />
      )}
      <Modal
        visible={full}
        animationType="slide"
        onRequestClose={() => {
          setFull(false);
        }}
      >
        <View style={styles.fullBar}>
          <Text style={styles.fullTitle}>{title}</Text>
          <Tip text={t('close')}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('close')}
              hitSlop={10}
              onPress={() => {
                setFull(false);
              }}
            >
              <Icon icon={X} size="md" color={colors.gold} />
            </Pressable>
          </Tip>
        </View>
        <Pdf source={{ uri }} style={styles.fullPdf} maxScale={4} />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  paper: { backgroundColor: '#E5E7EB', borderRadius: 10, padding: 8, alignItems: 'center' },
  small: { width: 210, height: 290, backgroundColor: '#E5E7EB' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  muted: { fontSize: 13, color: colors.muted },
  link: { fontSize: 13, color: colors.black, fontWeight: '600' },
  error: { fontSize: 14, color: colors.redText },
  fullBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.black,
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 12,
  },
  fullTitle: { color: colors.gold, fontSize: 17, fontWeight: '700' },
  fullPdf: { flex: 1, backgroundColor: '#E5E7EB' },
});
