// Small coloured label that shows the stage.
import { StyleSheet, Text, View } from 'react-native';

import { stageInfo } from '@/lib/theme';
import type { Stage } from '@/lib/types';

// Takes the stage and shows its name in its colour.
export function StageBadge({ stage }: { stage: Stage }) {
  // Name and colours of this stage.
  const info = stageInfo[stage];
  // What the user sees.
  return (
    <View style={[styles.badge, { backgroundColor: info.bg }]}>
      <Text style={[styles.text, { color: info.color }]}>{info.label}</Text>
    </View>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  text: { fontSize: 12, fontWeight: '600' },
});
