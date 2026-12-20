import { Pressable, Text, View } from 'react-native';
import { chipStyles } from './find/chips';
import { Tip } from './ui/Tip';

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
          <Tip text={hint?.(option)} key={String(option)}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled }}
              disabled={disabled}
              onPress={() => {
                onPick(option);
              }}
              style={[chipStyles.chip, on && chipStyles.chipOn]}
            >
              <Text style={[chipStyles.chipText, on && chipStyles.chipTextOn]}>
                {label(option)}
              </Text>
            </Pressable>
          </Tip>
        );
      })}
    </View>
  );
}
