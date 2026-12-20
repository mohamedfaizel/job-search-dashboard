import type { GuideId } from '@jobsearch/data';
import { GUIDE_GROUPS, guideOf, guidesFor, useMe } from '@jobsearch/data';
import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../lib/theme';
import { Icon } from './Icon';
import { GuideBody, usePlaceNames } from './ui/Guide';

/**
 * All guides on the phone: every feature that needs a key, a sign-in or a switch first, grouped
 * and searchable. A guide opens in place with its steps and buttons. Web-only guides (Chrome, the
 * bookmarks bar) are left out, and admin guides show for admins only.
 */
export function GuideList() {
  const t = useTranslations('Guide');
  const words = useTranslations('Guide.guides');
  const { data: me } = useMe();
  const places = usePlaceNames();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<GuideId | null>(null);
  const needle = query.trim().toLowerCase();
  const found = guidesFor({ admin: me?.role === 'ADMIN', web: false }).filter(
    (id) =>
      needle === '' ||
      `${words(`${id}.title`)} ${words(`${id}.text`, places)}`.toLowerCase().includes(needle),
  );
  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text style={styles.intro}>{t('all.intro')}</Text>
      <TextInput
        accessibilityLabel={t('all.search')}
        placeholder={t('all.search')}
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={setQuery}
        style={styles.search}
      />
      {found.length === 0 && (
        <Text accessibilityRole="alert" style={styles.intro}>
          {t('all.none', { query: query.trim() })}
        </Text>
      )}
      {GUIDE_GROUPS.map((group) => {
        const inGroup = found.filter((id) => guideOf(id).group === group);
        if (inGroup.length === 0) return null;
        return (
          <View key={group} style={styles.group}>
            <Text accessibilityRole="header" style={styles.heading}>
              {t(`group.${group}`)}
            </Text>
            {inGroup.map((id) => (
              <View key={id} style={[styles.card, open === id && styles.cardOpen]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open === id }}
                  onPress={() => {
                    setOpen(open === id ? null : id);
                  }}
                  style={styles.row}
                >
                  <Text style={styles.title}>{words(`${id}.title`)}</Text>
                  <Icon
                    icon={open === id ? ChevronDown : ChevronRight}
                    size="sm"
                    color={colors.muted}
                  />
                </Pressable>
                {open === id && <GuideBody id={id} />}
              </View>
            ))}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 12, gap: 12 },
  intro: { fontSize: 14, lineHeight: 20, color: colors.muted },
  search: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 16,
    backgroundColor: colors.white,
    color: colors.text,
  },
  group: { gap: 6 },
  heading: { fontSize: 15, fontWeight: '700', color: colors.text },
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingBottom: 4,
  },
  cardOpen: { borderTopWidth: 4, borderTopColor: colors.gold, paddingBottom: 12 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
});
