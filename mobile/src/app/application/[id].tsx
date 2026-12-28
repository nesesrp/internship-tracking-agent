// Detail page of one application. [id] in the file name is the number of the application.
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button } from '@/components/Button';
import { StageBadge } from '@/components/StageBadge';
import { StagePicker } from '@/components/StagePicker';
import { api } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { AppEvent, Application, Stage } from '@/lib/types';

// The detail screen.
export default function ApplicationDetail() {
  // Read the number from the address of the page.
  const { id } = useLocalSearchParams<{ id: string }>();
  // The number comes as text, so turn it into a real number.
  const appId = Number(id);
  // Used to go to another screen.
  const router = useRouter();
  const [app, setApp] = useState<Application | null>(null);
  const [events, setEvents] = useState<AppEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Gets the application and its timeline at the same time.
  const load = useCallback(async () => {
    try {
      const [a, ev] = await Promise.all([api.getApplication(appId), api.events(appId)]);
      setApp(a);
      setEvents(ev);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load');
    }
  }, [appId]);

  // Load the data when the screen opens.
  useEffect(() => {
    load();
  }, [load]);

  // Moves the card to another stage and loads the page again.
  async function moveTo(stage: Stage) {
    if (!app || stage === app.stage) return;
    setBusy(true);
    try {
      await api.changeStage(app.id, stage);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change stage');
    } finally {
      setBusy(false);
    }
  }

  // Asks "are you sure?" and then deletes the application.
  async function remove() {
    if (!app) return;
    // The real delete step, after the user says yes.
    const doDelete = async () => {
      await api.deleteApplication(app.id);
      router.back();
    };
    if (Platform.OS === 'web') {
      if (window.confirm(`Delete ${app.company}?`)) await doDelete();
    } else {
      Alert.alert('Delete application', `Delete ${app.company} – ${app.position}?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: doDelete },
      ]);
    }
  }

  if (error && !app) return <Text style={styles.error}>{error}</Text>;
  if (!app) return <ActivityIndicator style={{ marginTop: 40 }} />;

  // What the user sees.
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Stack.Screen options={{ title: app.company }} />

      <View style={styles.card}>
        <Text style={styles.company}>{app.company}</Text>
        <Text style={styles.position}>{app.position}</Text>
        <StageBadge stage={app.stage} />
        <View style={styles.details}>
          {app.source && <Detail label="Source" value={app.source} />}
          {app.location && <Detail label="Location" value={app.location} />}
          {app.applied_on && <Detail label="Applied on" value={formatDate(app.applied_on)} />}
          {app.deadline && <Detail label="Deadline" value={formatDate(app.deadline)} />}
          {app.interview_at && <Detail label="Interview" value={formatDateTime(app.interview_at)} />}
        </View>
        {app.url && (
          <Text style={styles.link} onPress={() => Linking.openURL(app.url!)}>
            Open posting ↗
          </Text>
        )}
      </View>

      <Pressable
        // This card opens the interview preparation.
        onPress={() => router.push(`/interview/${app.id}`)}
        style={({ pressed }) => [
          styles.prep,
          app.stage === 'interview' && styles.prepHighlight,
          pressed && { opacity: 0.85 },
        ]}
      >
        <Text style={styles.prepIcon}>🎯</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.prepTitle}>Prepare for interview</Text>
          <Text style={styles.prepText}>Likely questions, answer tips and topics to review, based on this posting</Text>
        </View>
        <Text style={styles.prepArrow}>›</Text>
      </Pressable>

      <Pressable
        // This card opens the CV match.
        onPress={() => router.push(`/cv-match/${app.id}`)}
        style={({ pressed }) => [styles.prep, pressed && { opacity: 0.85 }]}
      >
        <Text style={styles.prepIcon}>📄</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.prepTitle}>CV for this posting</Text>
          <Text style={styles.prepText}>Match score, missing skills and a tailored CV you can share as PDF</Text>
        </View>
        <Text style={styles.prepArrow}>›</Text>
      </Pressable>

      {/* The five stage buttons. */}
      <Section title="Move to stage">
        <StagePicker value={app.stage} onChange={moveTo} disabled={busy} />
        {error && <Text style={styles.error}>{error}</Text>}
      </Section>

      {app.description && (
        <Section title="Job posting">
          <Text style={styles.body}>{app.description}</Text>
        </Section>
      )}

      {/* The timeline, newest change first. */}
      <Section title="Timeline">
        {events
          .slice()
          .reverse()
          .map((e) => (
            <View key={e.id} style={styles.event}>
              <View style={styles.eventDot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.eventText}>{e.message}</Text>
                <Text style={styles.eventTime}>{formatDateTime(e.created_at)}</Text>
              </View>
            </View>
          ))}
      </Section>

      <Button title="Delete application" variant="danger" onPress={remove} />
    </ScrollView>
  );
}

// A box with a title. It is used for each part of the page.
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  // What the user sees.
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

// One line with a label and a value, for example Source: LinkedIn.
function Detail({ label, value }: { label: string; value: string }) {
  // What the user sees.
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: colors.card, borderRadius: 14, padding: 16, gap: 6 },
  company: { fontSize: 22, fontWeight: '800', color: colors.text },
  position: { fontSize: 16, color: colors.text, marginBottom: 4 },
  details: { marginTop: 10, gap: 6 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between' },
  detailLabel: { color: colors.muted, fontSize: 14 },
  detailValue: { color: colors.text, fontSize: 14, fontWeight: '600' },
  link: { color: colors.primary, fontWeight: '600', marginTop: 8 },
  section: { backgroundColor: colors.card, borderRadius: 14, padding: 16, gap: 10 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  body: { fontSize: 14, color: colors.text, lineHeight: 20 },
  event: { flexDirection: 'row', gap: 10 },
  eventDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary, marginTop: 6 },
  eventText: { fontSize: 14, color: colors.text },
  eventTime: { fontSize: 12, color: colors.muted },
  error: { color: colors.danger, padding: 4 },
  prep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  prepHighlight: { backgroundColor: '#FFFBEB', borderColor: '#FCD34D' },
  prepIcon: { fontSize: 26 },
  prepTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  prepText: { fontSize: 13, color: colors.muted, marginTop: 2 },
  prepArrow: { fontSize: 26, color: colors.muted },
});
