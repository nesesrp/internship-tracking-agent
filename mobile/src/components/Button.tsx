import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/lib/theme';

interface Props {
  title: string;
  onPress: () => void;
  loading?: boolean;
  variant?: 'primary' | 'ghost' | 'danger';
}

export function Button({ title, onPress, loading, variant = 'primary' }: Props) {
  const primary = variant === 'primary';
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

const styles = StyleSheet.create({
  base: { paddingVertical: 13, borderRadius: 10, alignItems: 'center' },
  primary: { backgroundColor: colors.primary },
  danger: { borderWidth: 1, borderColor: colors.danger },
  text: { fontSize: 15, fontWeight: '700' },
});
