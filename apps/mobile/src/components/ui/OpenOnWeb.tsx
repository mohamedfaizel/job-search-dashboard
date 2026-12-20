import { ExternalLink } from 'lucide-react-native';
import { Linking } from 'react-native';
import { useTranslations } from 'use-intl';
import { WEB_URL } from '../../lib/api';
import { TipButton } from '../ui/TipButton';

/** "Open on the web": the same page on the website, for what needs a big screen. */
export function OpenOnWeb({ path }: { path: string }) {
  const t = useTranslations('Menu');
  return (
    <TipButton
      label={t('openWeb')}
      tip={t('openWebTip')}
      lead={ExternalLink}
      onPress={() => {
        void Linking.openURL(`${WEB_URL}${path}`);
      }}
    />
  );
}
