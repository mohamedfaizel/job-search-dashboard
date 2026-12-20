import type { Profile } from '@jobsearch/data';
import { useUploadResume } from '@jobsearch/data';
import { FileUp } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { pickResumeFile } from '../../lib/pickFile';
import { useErrorText } from '../../lib/useErrorText';
import { tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { AchievementOffer } from '../setup/AchievementOffer';
import { TipButton } from '../ui/TipButton';

/**
 * Your master resume file: its name, and a button to pick a new PDF or Word file on the phone.
 * The API reads the text out of it and fills empty profile fields.
 */
export function ResumeUpload({
  fileName,
  onUploaded,
}: {
  fileName: string | null;
  onUploaded?: (profile: Profile) => void;
}) {
  const t = useTranslations('Resume');
  const errorText = useErrorText();
  const upload = useUploadResume();
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.text}>{fileName ? t('file', { name: fileName }) : t('noFile')}</Text>
      <View style={s.row}>
        <TipButton
          label={upload.isPending ? t('uploading') : fileName ? t('replace') : t('upload')}
          tip={t('uploadTip')}
          tone="dark"
          lead={upload.isPending ? undefined : FileUp}
          disabled={upload.isPending}
          onPress={() => {
            void pickResumeFile().then((file) => {
              if (file) upload.mutate(file, { onSuccess: onUploaded });
            });
          }}
        />
      </View>
      {upload.isSuccess && <Text style={s.muted}>{t('uploaded')}</Text>}
      {upload.isSuccess && <AchievementOffer key={upload.submittedAt} profile={upload.data} />}
      <ErrorLine text={upload.isError && errorText(upload.error)} />
    </View>
  );
}
