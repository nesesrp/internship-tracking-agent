// Card for a suggestion of the AI, with Approve and Reject buttons.
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/api';
import { colors } from '@/lib/theme';
import type { Suggestion } from '@/lib/types';

// The suggestion to show.
interface Props {
  suggestion: Suggestion;
  onResolved?: (s: Suggestion) => void;
}

/** Agent suggestion: nothing changes until the user taps Approve. */
export function SuggestionCard({ suggestion, onResolved }: Props) {
  // The suggestion as it is now. It changes after Approve or Reject.
  const [current, setCurrent] = useState(suggestion);
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Sends the user's decision to the backend. The change is made there.
  async function resolve(action: 'approve' | 'reject') {
    setBusy(action);
    setError(null);
    try {
      const updated =
        action === 'approve'
          ? await api.approveSuggestion(current.id)
          : await api.rejectSuggestion(current.id);
      setCurrent(updated);
      onResolved?.(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  }

  // What the user sees.
  return (
    <View style={styles.card}>
      <Text style={styles.title}>🤖 Agent suggestion</Text>
      <Text style={styles.summary}>{current.summary}</Text>
      {current.reason && <Text style={styles.reason}>{current.reason}</Text>}

      {/* Waiting: show the buttons. Answered: show the result. */}
      {current.status === 'pending' ? (
        <View style={styles.actions}>
          <Pressable style={[styles.btn, styles.approve]} onPress={() => resolve('approve')} disabled={!!busy}>
            {busy === 'approve' ? <ActivityIndicator color="#fff" /> : <Text style={styles.approveText}>Approve</Text>}
          </Pressable>
          <Pressable style={[styles.btn, styles.reject]} onPress={() => resolve('reject')} disabled={!!busy}>
            {busy === 'reject' ? <ActivityIndicator /> : <Text style={styles.rejectText}>Reject</Text>}
          </Pressable>
        </View>
      ) : (
        <Text style={[styles.status, { color: current.status === 'approved' ? '#15803D' : colors.muted }]}>
          {current.status === 'approved' ? '✓ Approved, board updated' : '✕ Rejected'}
        </Text>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  card: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 6,
    alignSelf: 'stretch',
  },
  title: { fontSize: 12, fontWeight: '700', color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.4 },
  summary: { fontSize: 15, fontWeight: '600', color: colors.text },
  reason: { fontSize: 13, color: colors.muted },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  btn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  approve: { backgroundColor: colors.primary },
  approveText: { color: '#fff', fontWeight: '700' },
  reject: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  rejectText: { color: colors.text, fontWeight: '600' },
  status: { fontSize: 13, fontWeight: '600', marginTop: 2 },
  error: { color: colors.danger, fontSize: 13 },
});
