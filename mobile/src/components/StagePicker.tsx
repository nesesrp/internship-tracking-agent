// The five stage buttons. Used in the add form and on the detail page.
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, stageInfo } from '@/lib/theme';
import { STAGES, type Stage } from '@/lib/types';

// value is the selected stage. onChange runs when another one is tapped.
interface Props {
  value: Stage;
  onChange: (stage: Stage) => void;
  disabled?: boolean;
}

// Shows one button for each stage.
export function StagePicker({ value, onChange, disabled }: Props) {
  // What the user sees.
  return (
    <View style={styles.row}>
      {STAGES.map((stage) => {
        // Name and colours of this stage.
        const info = stageInfo[stage];
        // The selected stage is coloured.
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

// Styles: colours, sizes and spaces of this file.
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
