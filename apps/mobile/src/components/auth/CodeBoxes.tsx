import type { ComponentRef } from 'react';
import { useRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { colors } from '../../lib/theme';

const LENGTH = 6;

/**
 * Six boxes for a 6-digit code, like the website: number keyboard, the next box gets the focus,
 * Backspace on an empty box goes back, and a pasted or auto-filled code fills all six.
 */
export function CodeBoxes({
  value,
  onChange,
  label,
  invalid = false,
  disabled = false,
}: {
  value: string;
  onChange: (code: string) => void;
  label: string;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const boxes = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);
  const digits = Array.from({ length: LENGTH }, (_, index) => value[index] ?? '');

  const put = (index: number, typed: string) => {
    const only = typed.replace(/\D/g, '');
    const next = [...digits];
    if (only.length > 1) {
      // Pasted or auto-filled: spread it from the first box.
      const code = only.slice(0, LENGTH);
      onChange(code);
      boxes.current[Math.min(code.length, LENGTH - 1)]?.focus();
      return;
    }
    next[index] = only;
    onChange(next.join('').slice(0, LENGTH));
    if (only && index < LENGTH - 1) boxes.current[index + 1]?.focus();
  };

  return (
    <View accessibilityRole="none" accessibilityLabel={label} style={styles.row}>
      {digits.map((digit, index) => (
        <TextInput
          // The boxes never move, so their place is their name.
          key={index}
          ref={(node) => {
            boxes.current[index] = node;
          }}
          accessibilityLabel={`${label} ${String(index + 1)}`}
          value={digit}
          editable={!disabled}
          keyboardType="number-pad"
          inputMode="numeric"
          textContentType={index === 0 ? 'oneTimeCode' : 'none'}
          autoComplete={index === 0 ? 'sms-otp' : 'off'}
          maxLength={index === 0 ? LENGTH : 2}
          selectTextOnFocus
          onChangeText={(text) => {
            // A box that had a digit gets the new one typed after it.
            put(index, digit && text.length === 2 ? text.slice(1) : text);
          }}
          onKeyPress={({ nativeEvent }) => {
            if (nativeEvent.key === 'Backspace' && !digit && index > 0) {
              boxes.current[index - 1]?.focus();
            }
          }}
          style={[styles.box, invalid && styles.invalid]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginVertical: 8 },
  box: {
    width: 44,
    height: 52,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
    backgroundColor: colors.white,
  },
  invalid: { borderColor: colors.red },
});
