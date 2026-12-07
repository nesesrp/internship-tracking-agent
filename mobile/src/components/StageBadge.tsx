import { StyleSheet, Text, View } from 'react-native';

import { stageInfo } from '@/lib/theme';
import type { Stage } from '@/lib/types';

export function StageBadge({ stage }: { stage: Stage }) {
  const info = stageInfo[stage];
  return (
    <View style={[styles.badge, { backgroundColor: info.bg }]}>
      <Text style={[styles.text, { color: info.color }]}>{info.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  text: { fontSize: 12, fontWeight: '600' },
});
