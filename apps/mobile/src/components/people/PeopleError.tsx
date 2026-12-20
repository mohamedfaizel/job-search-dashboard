import { getErrorCode } from '@jobsearch/data';
import { router } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { IconText } from '../Icon';
import { ErrorGuide } from '../ui/Guide';
import { Box, peopleStyles as s, TipButton } from '../ui/TipButton';

/**
 * Shown when the server says People is off for you, or the person is not yours. The server
 * decides; the phone has no copy of anyone's data.
 */
export function PeopleBlocked({ code }: { code: 'PEOPLE_DISABLED' | 'CONTACT_NOT_FOUND' }) {
  const t = useTranslations('People');
  if (code === 'PEOPLE_DISABLED') {
    return (
      <Box tone="warn">
        <View accessible accessibilityRole="alert">
          <IconText icon={Lock} color="#7C2D12" style={[s.warnText, s.bold]}>
            {t('off.title')}
          </IconText>
        </View>
        <Text style={s.warnText}>{t('off.text')}</Text>
        <TipButton
          label={t('off.open')}
          tip={t('off.openTip')}
          onPress={() => {
            router.push('/account');
          }}
        />
      </Box>
    );
  }
  return (
    <Box tone="error">
      <Text accessibilityRole="alert" style={[s.errorText, s.bold]}>
        {t('notYours.title')}
      </Text>
      <Text style={s.errorText}>{t('notYours.text')}</Text>
    </Box>
  );
}

/** A failed request: the special People messages, or the error as a sentence. */
export function PeopleError({ error }: { error: unknown }) {
  const errorText = useErrorText();
  const code = getErrorCode(error)?.code;
  if (code === 'PEOPLE_DISABLED' || code === 'CONTACT_NOT_FOUND') {
    return <PeopleBlocked code={code} />;
  }
  // A missing or refused key: the error and the buttons that fix it.
  return <ErrorGuide error={error} text={errorText(error)} />;
}

/** "← Back to people". */
export function BackLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
    >
      <Text style={s.link}>← {label}</Text>
    </Pressable>
  );
}
