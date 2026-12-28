// Button used on all screens.
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/lib/theme';

// loading shows a spinner. variant changes the colour.
interface Props {
  title: string;
  onPress: () => void;
  loading?: boolean;
  variant?: 'primary' | 'ghost' | 'danger';
}

// The button. It cannot be tapped while loading.
export function Button({ title, onPress, loading, variant = 'primary' }: Props) {
  // Is it the main (filled) button?
  const primary = variant === 'primary';
  // What the user sees.
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      style={({ pressed }) => [
        styles.base,
        primary && styles.primary,
        variant === 'danger' && styles.danger,
        pressed && { opacity: 0.8 },
      ]}
    >
      {/* While loading, show a spinner instead of the text. */}
      {loading ? (
        <ActivityIndicator color={primary ? '#fff' : colors.primary} />
      ) : (
        <Text
          style={[
            styles.text,
            { color: primary ? '#fff' : variant === 'danger' ? colors.danger : colors.primary },
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  base: { paddingVertical: 13, borderRadius: 10, alignItems: 'center' },
  primary: { backgroundColor: colors.primary },
  danger: { borderWidth: 1, borderColor: colors.danger },
  text: { fontSize: 15, fontWeight: '700' },
});
