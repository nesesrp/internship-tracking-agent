import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, stageInfo } from '@/lib/theme';
import { STAGES, type Stage } from '@/lib/types';

interface Props {
  value: Stage;
  onChange: (stage: Stage) => void;
  disabled?: boolean;
}

export function StagePicker({ value, onChange, disabled }: Props) {
  return (
    <View style={styles.row}>
      {STAGES.map((stage) => {
        const info = stageInfo[stage];
        const active = stage === value;
        return (
          <Pressable
            key={stage}
            disabled={disabled}
            onPress={() => onChange(stage)}
            style={[
              styles.chip,
              active ? { backgroundColor: info.bg, borderColor: info.color } : null,
            ]}
          >
            <Text style={[styles.text, active ? { color: info.color } : null]}>{info.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  text: { fontSize: 13, fontWeight: '600', color: colors.muted },
});
