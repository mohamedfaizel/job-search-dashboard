import type { ReactNode } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { colors } from '../../lib/theme';
import { tabStyles as s } from '../job/parts';

/** "Label ........ value": one number or word on an admin card. */
export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <View style={styles.stat}>
      <View style={styles.grow}>
        <Text style={s.text}>{label}</Text>
        {note && <Text style={s.muted}>{note}</Text>}
      </View>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

/** A switch with its label and hint, read out as one switch. */
export function SwitchRow({
  label,
  hint,
  value,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <View style={styles.stat}>
      <View style={styles.grow}>
        <Text style={s.text}>{label}</Text>
        <Text style={s.muted}>{hint}</Text>
      </View>
      <Switch
        accessibilityLabel={label}
        accessibilityHint={hint}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: colors.black, false: colors.line }}
        thumbColor={value ? colors.gold : colors.white}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stat: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
  grow: { flex: 1 },
  value: { fontSize: 15, fontWeight: '700', color: colors.text },
});
