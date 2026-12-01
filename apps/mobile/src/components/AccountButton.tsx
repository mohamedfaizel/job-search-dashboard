import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useTranslations } from 'use-intl';

/** The 👤 in the black bar: opens Account (download your data, delete your account). */
export function AccountButton() {
  const t = useTranslations('Account');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('title')}
      hitSlop={8}
      style={({ pressed }) => ({ paddingHorizontal: 6, opacity: pressed ? 0.6 : 1 })}
      onPress={() => {
        router.push('/account');
      }}
    >
      <Text style={{ fontSize: 18 }}>👤</Text>
    </Pressable>
  );
}
