import { Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { chipStyles } from '../find/chips';
import { Icon } from '../Icon';
import { tabStyles as s } from '../job/parts';
import { TipButton } from '../ui/TipButton';

/**
 * A list of words as chips that wrap (never a sideways scroll): type one and press + (or the
 * keyboard's Done), tap a chip's X to take it off. Commas add several at once.
 */
export function ChipInput({
  label,
  placeholder,
  values,
  max,
  onChange,
}: {
  label: string;
  placeholder: string;
  values: string[];
  max?: number;
  onChange: (values: string[]) => void;
}) {
  const t = useTranslations('Market');
  const [text, setText] = useState('');
  const full = max !== undefined && values.length >= max;
  const add = () => {
    // Each word once, whatever its capitals, and never more than `max`.
    const next = [...values];
    for (const word of text.split(',').map((w) => w.trim())) {
      if (word && !next.some((v) => v.toLowerCase() === word.toLowerCase())) next.push(word);
    }
    const kept = next.slice(0, max);
    if (kept.length !== values.length) onChange(kept);
    setText('');
  };
  return (
    <View style={styles.wrap}>
      <Text style={s.label}>{label}</Text>
      {values.length > 0 && (
        <View style={chipStyles.chips}>
          {values.map((value) => (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={t('removeChip', { value })}
              onPress={() => {
                onChange(values.filter((v) => v !== value));
              }}
              style={[chipStyles.chip, chipStyles.chipOn, styles.chip]}
            >
              <Text style={[chipStyles.chipText, chipStyles.chipTextOn]}>{value}</Text>
              <Icon icon={X} size="xs" color={colors.gold} />
            </Pressable>
          ))}
        </View>
      )}
      {!full && (
        <View style={s.row}>
          <TextInput
            accessibilityLabel={label}
            placeholder={placeholder}
            placeholderTextColor={colors.muted}
            value={text}
            onChangeText={setText}
            onSubmitEditing={add}
            returnKeyType="done"
            autoCorrect={false}
            style={[s.input, styles.grow]}
          />
          <TipButton
            label={t('add', { what: label })}
            tip={t('addTip')}
            icon={Plus}
            tone="dark"
            disabled={text.trim() === ''}
            onPress={add}
          />
        </View>
      )}
      {full && <Text style={s.muted}>{t('max', { max })}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  grow: { flex: 1 },
});
