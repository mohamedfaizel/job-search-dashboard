import { StyleSheet } from 'react-native';
import { colors } from '../../lib/theme';

/** Round chips to pick one of a few choices, the open one black with gold text. */
export const chipStyles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  chipOn: { backgroundColor: colors.black, borderColor: colors.black },
  chipText: { fontSize: 14, color: colors.text },
  chipTextOn: { color: colors.gold, fontWeight: '600' },
});
