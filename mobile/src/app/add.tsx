// Form for adding a new posting.
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { StagePicker } from '@/components/StagePicker';
import { api } from '@/lib/api';
import { isIsoDate } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { Stage } from '@/lib/types';

// The form screen.
export default function AddApplication() {
  // Used to go to another screen.
  const router = useRouter();
  // One state for each field of the form.
  const [company, setCompany] = useState('');
  const [position, setPosition] = useState('');
  const [source, setSource] = useState('');
  const [location, setLocation] = useState('');
  const [url, setUrl] = useState('');
  const [deadline, setDeadline] = useState('');
  const [description, setDescription] = useState('');
  const [stage, setStage] = useState<Stage>('saved');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Checks the form, sends it to the backend and goes back to the board.
  async function save() {
    setError(null);
    // Company and position must be filled in.
    if (!company.trim() || !position.trim()) return setError('Company and position are required.');
    if (deadline && !isIsoDate(deadline)) return setError('Deadline must look like 2026-12-31.');
    setSaving(true);
    try {
      // Empty fields are sent as null.
      await api.createApplication({
        company: company.trim(),
        position: position.trim(),
        source: source.trim() || null,
        location: location.trim() || null,
        url: url.trim() || null,
        deadline: deadline || null,
        description: description.trim() || null,
        stage,
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  }

  // What the user sees.
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <Pressable onPress={() => router.back()} hitSlop={10}>
              <Text style={styles.cancel}>Cancel</Text>
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Field label="Company *" value={company} onChangeText={setCompany} placeholder="Nova Yazılım" />
        <Field label="Position *" value={position} onChangeText={setPosition} placeholder="Software Intern" />
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Field label="Source" value={source} onChangeText={setSource} placeholder="LinkedIn, Kariyer.net…" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Location" value={location} onChangeText={setLocation} placeholder="İstanbul / Remote" />
          </View>
        </View>
        <Field
          label="Posting link"
          value={url}
          onChangeText={setUrl}
          placeholder="https://…"
          autoCapitalize="none"
          keyboardType="url"
        />
        <Field
          label="Deadline (YYYY-MM-DD)"
          value={deadline}
          onChangeText={setDeadline}
          placeholder="2026-12-31"
          autoCapitalize="none"
        />
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>Stage</Text>
          <StagePicker value={stage} onChange={setStage} />
        </View>
        <Field
          label="Job posting text"
          value={description}
          onChangeText={setDescription}
          placeholder="Paste the posting text here."
          multiline
          style={{ minHeight: 120, textAlignVertical: 'top' }}
        />
        {error && <Text style={styles.error}>{error}</Text>}
        <Button title="Save" onPress={save} loading={saving} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 48, maxWidth: 640, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', gap: 12 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted },
  error: { color: colors.danger },
  cancel: { color: colors.primary, fontSize: 16, fontWeight: '600' },
});
