// CV screen: upload a PDF or paste the text.
import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { Cv } from '@/lib/types';

// The CV screen.
export default function CvScreen() {
  const [cv, setCv] = useState<Cv | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [showFull, setShowFull] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Get the saved CV when the screen opens.
  useEffect(() => {
    api
      .getCv()
      .then(setCv)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load'))
      .finally(() => setLoading(false));
  }, []);

  // Lets the user choose a PDF and sends it to the backend.
  async function pickFile() {
    setError(null);
    setMessage(null);
    // Open the file window of the phone.
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'text/plain'],
      copyToCacheDirectory: true,
    });
    if (result.canceled) return;
    // The chosen file.
    const asset = result.assets[0];
    setBusy(true);
    try {
      // The browser and the phone send files in different ways.
      const file =
        Platform.OS === 'web' && asset.file
          ? asset.file
          : { uri: asset.uri, name: asset.name, type: asset.mimeType ?? 'application/pdf' };
      setCv(await api.uploadCv(file));
      setMessage('CV uploaded ✓');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  }

  // Saves the pasted text.
  async function saveText() {
    setError(null);
    if (text.trim().length < 50) return setError('Please paste your full CV (at least 50 characters).');
    setBusy(true);
    try {
      setCv(await api.saveCvText(text));
      setPasting(false);
      setText('');
      setMessage('CV saved ✓');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <ActivityIndicator style={{ marginTop: 40 }} />;

  // What the user sees.
  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.card}>
        <Text style={styles.icon}>📄</Text>
        <Text style={styles.title}>{cv ? 'Your CV' : 'Add your CV'}</Text>
        <Text style={styles.text}>
          The agent uses it to check how well you match each posting, to tailor your CV for a posting, and to
          add questions about your own projects to interview prep.
        </Text>
        {cv && (
          <Text style={styles.meta}>
            {cv.filename ? `${cv.filename} · ` : 'Pasted text · '}updated {formatDateTime(cv.updated_at)}
          </Text>
        )}
        {message && <Text style={styles.success}>{message}</Text>}
        {error && <Text style={styles.error}>{error}</Text>}
        <Button title={cv ? 'Upload a new PDF' : 'Upload PDF'} onPress={pickFile} loading={busy && !pasting} />
        {!pasting && <Button title="Paste text instead" variant="ghost" onPress={() => setPasting(true)} />}
      </View>

      {pasting && (
        <View style={styles.card}>
          <Field
            label="CV text"
            value={text}
            onChangeText={setText}
            placeholder="Paste your whole CV here…"
            multiline
            style={{ minHeight: 220, textAlignVertical: 'top' }}
          />
          <Button title="Save" onPress={saveText} loading={busy} />
          <Button title="Cancel" variant="ghost" onPress={() => setPasting(false)} />
        </View>
      )}

      {/* Shows exactly what the AI will read. */}
      {cv && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>What the agent reads</Text>
          <Text style={styles.cvText} numberOfLines={showFull ? undefined : 12}>
            {cv.text}
          </Text>
          <Pressable onPress={() => setShowFull(!showFull)}>
            <Text style={styles.link}>{showFull ? 'Show less' : 'Show all'}</Text>
          </Pressable>
          <Text style={styles.hint}>
            If something important is missing here (e.g. a scanned PDF), paste the text instead.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 18, gap: 12 },
  icon: { fontSize: 36, textAlign: 'center' },
  title: { fontSize: 20, fontWeight: '800', color: colors.text, textAlign: 'center' },
  text: { fontSize: 14, color: colors.muted, textAlign: 'center', lineHeight: 20 },
  meta: { fontSize: 13, color: colors.text, textAlign: 'center', fontWeight: '600' },
  success: { color: '#15803D', textAlign: 'center', fontWeight: '600' },
  error: { color: colors.danger, textAlign: 'center' },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  cvText: { fontSize: 13, color: colors.text, lineHeight: 19 },
  link: { color: colors.primary, fontWeight: '600' },
  hint: { fontSize: 12, color: colors.muted },
});
