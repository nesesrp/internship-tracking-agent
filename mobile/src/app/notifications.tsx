// Notifications screen: recent and upcoming reminders.
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { RemindersCard } from '@/components/RemindersCard';
import { formatDateTime } from '@/lib/format';
import { fetchInbox, INBOX_DAYS, markInboxSeen, type Inbox } from '@/lib/notifications';
import { colors } from '@/lib/theme';
import type { Reminder } from '@/lib/types';

/** "2 hours ago", "in 3 days"… */
function relative(iso: string): string {
  // Time between now and the reminder, in minutes, hours and days.
  const diff = Date.parse(iso) - Date.now();
  const abs = Math.abs(diff);
  const minutes = Math.round(abs / 60_000);
  const hours = Math.round(abs / 3_600_000);
  const days = Math.round(abs / 86_400_000);
  const text =
    minutes < 60
      ? `${Math.max(minutes, 1)} min`
      : hours < 24
        ? `${hours} hour${hours === 1 ? '' : 's'}`
        : `${days} day${days === 1 ? '' : 's'}`;
  return diff < 0 ? `${text} ago` : `in ${text}`;
}

// The list comes from the backend, the settings are at the bottom.
export default function NotificationsScreen() {
  // Used to go to another screen.
  const router = useRouter();
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Gets the list and marks it as read.
  const load = useCallback(async () => {
    try {
      setInbox(await fetchInbox());
      setError(null);
      await markInboxSeen(); // opening the screen reads them (the dots stay until next visit)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load notifications');
    }
  }, []);

  // Load the list each time the screen opens.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Pull down to refresh.
  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  // Tapping a reminder opens its application.
  const open = (r: Reminder) => router.push(`/application/${r.application_id}`);

  // What the user sees.
  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {error && <Text style={styles.error}>{error}</Text>}
      {!inbox && !error && <ActivityIndicator style={{ marginTop: 40 }} />}

      {inbox && (
        <>
          <Text style={styles.sectionTitle}>Recent</Text>
          {inbox.recent.length === 0 ? (
            <Empty text={`Nothing in the last ${INBOX_DAYS} days.`} />
          ) : (
            inbox.recent.map((r) => (
              <Item key={r.id} r={r} unread={Date.parse(r.fire_at) > inbox.seenAt} onPress={() => open(r)} />
            ))
          )}

          <Text style={[styles.sectionTitle, { marginTop: 8 }]}>Upcoming</Text>
          {inbox.upcoming.length === 0 ? (
            <Empty text="No reminders coming up. Add a deadline or an interview date to a card." />
          ) : (
            inbox.upcoming.map((r) => <Item key={r.id} r={r} upcoming onPress={() => open(r)} />)
          )}
        </>
      )}

      <View style={{ marginTop: 8 }}>
        <RemindersCard showUpcoming={false} onChange={load} />
      </View>
    </ScrollView>
  );
}

// One reminder in the list.
function Item({ r, unread, upcoming, onPress }: { r: Reminder; unread?: boolean; upcoming?: boolean; onPress: () => void }) {
  // What the user sees.
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.item, unread && styles.itemUnread, pressed && { opacity: 0.85 }]}>
      <View style={[styles.icon, { backgroundColor: r.kind === 'interview' ? '#FEF3C7' : '#E0E7FF' }]}>
        <Text style={{ fontSize: 18 }}>{r.kind === 'interview' ? '🗓' : '⏰'}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.itemTop}>
          <Text style={[styles.when, upcoming && { color: colors.muted }]}>
            {upcoming ? `${formatDateTime(r.fire_at)} · ${relative(r.fire_at)}` : relative(r.fire_at)}
          </Text>
          {unread && <View style={styles.dot} />}
        </View>
        {/* the emoji is already in the icon on the left; keep it only in the phone notification */}
        <Text style={[styles.title, upcoming && { color: colors.muted }]}>
          {r.title.replace(/\s*\p{Extended_Pictographic}\uFE0F?$/u, '')}
        </Text>
        <Text style={styles.body}>{r.body}</Text>
      </View>
    </Pressable>
  );
}

// Shown when a list is empty.
function Empty({ text }: { text: string }) {
  return <Text style={styles.empty}>{text}</Text>;
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  container: { padding: 16, gap: 10, paddingBottom: 48, maxWidth: 640, width: '100%', alignSelf: 'center' },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  error: { color: colors.danger },
  empty: { color: colors.muted, fontSize: 13, paddingVertical: 8 },
  item: { flexDirection: 'row', gap: 12, backgroundColor: colors.card, borderRadius: 14, padding: 14 },
  itemUnread: { backgroundColor: '#F5F3FF', borderWidth: 1, borderColor: '#DDD6FE' },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  itemTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  when: { fontSize: 12, fontWeight: '700', color: colors.primary },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  body: { fontSize: 13, color: colors.muted, lineHeight: 18 },
});
