import type { Job, JobResume } from '@jobsearch/data';
import { jobResumeUrl, useUpdateJobStatus } from '@jobsearch/data';
import { Check, CircleCheck, ExternalLink, FileText, Mail } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { downloadPdfs, useAlsoDownload } from '../../../lib/downloads';
import { colors } from '../../../lib/theme';
import { useErrorText } from '../../../lib/useErrorText';
import { Icon } from '../../Icon';
import { MenuPicker } from '../../ui/MenuPicker';
import { PdfPreview } from '../../ui/PdfPreview';
import { Tip } from '../../ui/Tip';
import { TipButton } from '../../ui/TipButton';
import { Card, CopyShare, tabStyles as s } from '../parts';

type Doc = 'resume' | 'cover';

/**
 * Step 3: look at the tailored resume and cover letter as PDFs (a menu picks which; full screen
 * to zoom; Save or share), copy the form answers, open the ad, and say "I applied".
 */
export function KitSend({ job, kit }: { job: Job; kit: JobResume }) {
  const t = useTranslations('Kit');
  const errorText = useErrorText();
  const status = useUpdateJobStatus();
  const [doc, setDoc] = useState<Doc>('resume');
  const base = jobResumeUrl(job.id);
  const hasCover = kit.coverLetter.trim() !== '';
  const applied = job.applicationStatus !== 'NONE' && job.applicationStatus !== 'SAVED';
  const url = job.url;
  const [also, setAlso] = useAlsoDownload();
  const [downloadError, setDownloadError] = useState(false);
  const pdfs = [
    { url: `${base}/resume.pdf`, name: 'resume.pdf' },
    ...(hasCover ? [{ url: `${base}/cover-letter.pdf`, name: 'cover-letter.pdf' }] : []),
  ];
  return (
    <>
      <Card title={t('pdfTitle')}>
        {hasCover && (
          <MenuPicker
            title={t('pdfMenu')}
            tip={t('pdfMenuTip')}
            value={doc}
            options={[
              { key: 'resume', label: t('parts.resume'), icon: FileText },
              { key: 'cover', label: t('parts.coverLetter'), icon: Mail },
            ]}
            onChange={setDoc}
          />
        )}
        <PdfPreview
          key={doc}
          url={doc === 'resume' ? `${base}/resume.pdf` : `${base}/cover-letter.pdf`}
          name={doc === 'resume' ? 'resume.pdf' : 'cover-letter.pdf'}
          version={kit.updatedAt}
          title={doc === 'resume' ? t('parts.resume') : t('parts.coverLetter')}
          download
        />
      </Card>
      {kit.formAnswers.trim() !== '' && (
        <Card title={t('parts.formAnswers')}>
          <Text selectable style={s.text} numberOfLines={12}>
            {kit.formAnswers}
          </Text>
          <CopyShare text={kit.formAnswers} title={t('parts.formAnswers')} />
        </Card>
      )}
      <Card title={t('applyTitle')}>
        {url && (
          <>
            <Tip text={t('alsoDownloadTip')}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: also }}
                accessibilityLabel={t('alsoDownload')}
                onPress={() => {
                  setAlso(!also);
                }}
                style={styles.row}
              >
                <View style={[styles.box, also && styles.boxOn]}>
                  {also && <Icon icon={Check} size="xs" color={colors.gold} />}
                </View>
                <Text style={s.text}>{t('alsoDownload')}</Text>
              </Pressable>
            </Tip>
            <TipButton
              label={t('openAd')}
              tip={t('openAdTip')}
              lead={ExternalLink}
              onPress={() => {
                setDownloadError(false);
                if (also) {
                  downloadPdfs(pdfs).catch(() => {
                    setDownloadError(true);
                  });
                }
                void Linking.openURL(url);
              }}
            />
            {downloadError && (
              <Text accessibilityRole="alert" style={s.error}>
                {t('downloadFailed')}
              </Text>
            )}
          </>
        )}
        {applied ? (
          <Text style={s.text}>{t('appliedDone')}</Text>
        ) : (
          <TipButton
            label={t('applied')}
            tip={t('appliedTip')}
            lead={CircleCheck}
            tone="dark"
            disabled={status.isPending}
            onPress={() => {
              status.mutate({ id: job.id, status: 'APPLIED' });
            }}
          />
        )}
        {status.isError && (
          <Text accessibilityRole="alert" style={s.error}>
            {errorText(status.error)}
          </Text>
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.black },
});
