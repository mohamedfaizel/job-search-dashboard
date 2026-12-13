import { Pressable, Text, View } from 'react-native';
import { chipStyles } from './find/chips';

/** A row of chips where one is picked, read out as radio buttons. */
export function ChoiceChips<T extends string | number | null>({
  options,
  value,
  label,
  hint,
  disabled,
  onPick,
}: {
  options: readonly T[];
  value: T;
  label: (option: T) => string;
  hint?: (option: T) => string;
  disabled?: boolean;
  onPick: (option: T) => void;
}) {
  return (
    <View style={chipStyles.chips} accessibilityRole="radiogroup">
      {options.map((option) => {
        const on = option === value;
        return (
          <Pressable
            key={String(option)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled }}
            accessibilityHint={hint?.(option)}
            disabled={disabled}
            onPress={() => {
              onPick(option);
            }}
            style={[chipStyles.chip, on && chipStyles.chipOn]}
          >
            <Text style={[chipStyles.chipText, on && chipStyles.chipTextOn]}>{label(option)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
