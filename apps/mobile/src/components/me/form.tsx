import type { ReactNode } from 'react';
import type { TextInputProps } from 'react-native';
import { Switch, Text, TextInput, View } from 'react-native';
import { colors } from '../../lib/theme';
import { tabStyles as s } from '../job/parts';

/** A label with its text box. The label is also what a screen reader says. */
export function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & Omit<TextInputProps, 'accessibilityLabel' | 'style'>) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} accessibilityHint={hint} style={s.input} {...input} />
      {hint && <Text style={s.muted}>{hint}</Text>}
    </View>
  );
}

/** "a, b, c" as a list, without empty entries. */
export function splitList(text: string): string[] {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

/** A row with a title, a short line under it and an on/off switch, in gold when on. */
export function SwitchRow({
  label,
  hint,
  value,
  disabled,
  onChange,
  children,
}: {
  label: string;
  hint: string;
  value: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <View style={s.row}>
      <View style={{ flex: 1 }}>
        <Text style={s.label}>{label}</Text>
        <Text style={s.muted}>{hint}</Text>
        {children}
      </View>
      <Switch
        accessibilityLabel={label}
        accessibilityHint={hint}
        value={value}
        disabled={disabled}
        trackColor={{ true: colors.gold, false: colors.line }}
        thumbColor={colors.white}
        onValueChange={onChange}
      />
    </View>
  );
}

/** A red line saying what went wrong, read out by screen readers. */
export function ErrorLine({ text }: { text: string | null | false | undefined }) {
  if (!text) return null;
  return (
    <Text accessibilityRole="alert" style={s.error}>
      {text}
    </Text>
  );
}
