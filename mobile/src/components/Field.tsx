// Text box with a label. Used in all forms.
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { colors } from '@/lib/theme';

// ...props passes all other settings to the normal TextInput.
export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  // What the user sees.
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor="#A0A4B0" style={[styles.input, style]} {...props} />
    </View>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
  },
});
