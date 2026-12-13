import { Search } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import type { JobView } from '../lib/jobActions';
import { JOB_VIEWS } from '../lib/jobActions';
import { colors } from '../lib/theme';
import { chipStyles } from './find/chips';
import { Icon } from './Icon';

/** The search box and the quick filter chips above the job list. */
export function JobFilters({
  search,
  onSearch,
  view,
  onView,
}: {
  search: string;
  onSearch: (text: string) => void;
  view: JobView;
  onView: (view: JobView) => void;
}) {
  const t = useTranslations('Filters');
  return (
    <View style={styles.wrap}>
      <View style={styles.search}>
        <Icon icon={Search} size="sm" color={colors.muted} />
        <TextInput
          accessibilityLabel={t('search')}
          accessibilityHint={t('searchTip')}
          placeholder={t('search')}
          placeholderTextColor={colors.muted}
          value={search}
          onChangeText={onSearch}
          returnKeyType="search"
          autoCorrect={false}
          style={styles.input}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        contentContainerStyle={styles.chips}
      >
        {JOB_VIEWS.map((key) => (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: view === key }}
            accessibilityHint={t(`${key}Tip`)}
            onPress={() => {
              onView(key);
            }}
            style={[chipStyles.chip, view === key && chipStyles.chipOn]}
          >
            <Text style={[chipStyles.chipText, view === key && chipStyles.chipTextOn]}>
              {t(key)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    paddingHorizontal: 10,
  },
  input: { flex: 1, minHeight: 42, fontSize: 15, color: colors.text },
  chips: { gap: 6 },
});
