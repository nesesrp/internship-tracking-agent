// Main screen: the Kanban board.
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { daysUntil, formatDate } from '@/lib/format';
import { askPermission, fetchInbox, syncReminders } from '@/lib/notifications';
import { colors, stageInfo } from '@/lib/theme';
import { STAGES, type Application, type Board } from '@/lib/types';

// The app asks for the notification permission only once.
let askedForNotifications = false;

// The board screen.
export default function BoardScreen() {
  // Used to go to another screen.
  const router = useRouter();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  // The cards from the backend, grouped by stage.
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Number on the bell icon.
  const [unread, setUnread] = useState(0);

  // Gets the board from the backend and updates the reminders on the phone.
  const load = useCallback(async () => {
    try {
      setBoard(await api.board());
      setError(null);
      // keep the scheduled reminders in step with the board (stages and dates may have changed)
      if (!askedForNotifications) {
        askedForNotifications = true;
        await askPermission().catch(() => false);
      }
      syncReminders().catch(() => {}); // reminders are optional; never block the board
      fetchInbox()
        .then((inbox) => setUnread(inbox.unread))
        .catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load applications');
    }
  }, []);

  // reload every time the board comes back into view (after adding / editing)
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

  // Width of one column. The next column can be seen a little.
  const columnWidth = Math.min(300, width * 0.8);
  // Number of all applications.
  const total = board ? STAGES.reduce((n, s) => n + board[s].length, 0) : 0;

  // What the user sees.
  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <Pressable onPress={() => router.push('/cv')} hitSlop={10}>
              <Text style={styles.headerLink}>📄 My CV</Text>
            </Pressable>
          ),
          headerRight: () => (
            <View style={styles.headerRight}>
              <Pressable onPress={() => router.push('/notifications')} hitSlop={8} style={styles.bell}>
                <Text style={{ fontSize: 20 }}>🔔</Text>
                {unread > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
                  </View>
                )}
              </Pressable>
              <Pressable onPress={() => router.push('/profile')} hitSlop={8} style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {(user?.full_name || user?.email || '?').trim()[0].toLocaleUpperCase('tr')}
                </Text>
              </Pressable>
            </View>
          ),
        }}
      />

      <Text style={styles.greeting}>
        Hi{user?.full_name ? `, ${user.full_name.split(' ')[0]}` : ''} 👋 · {total} application
        {total === 1 ? '' : 's'}
      </Text>

      {error && <Text style={styles.error}>{error}</Text>}
      {!board && !error && <ActivityIndicator style={{ marginTop: 40 }} />}

      {board && (
        <ScrollView
          horizontal
          contentContainerStyle={styles.columns}
          showsHorizontalScrollIndicator={false}
          snapToInterval={columnWidth + 12}
          decelerationRate="fast"
        >
          {/* One column for each stage. */}
          {STAGES.map((stage) => {
            // Name and colours of this stage.
            const info = stageInfo[stage];
            // Cards in this column.
            const items = board[stage];
            return (
              <View key={stage} style={[styles.column, { width: columnWidth }]}>
                <View style={styles.columnHeader}>
                  <View style={[styles.dot, { backgroundColor: info.color }]} />
                  <Text style={styles.columnTitle}>{info.label}</Text>
                  <Text style={styles.count}>{items.length}</Text>
                </View>
                <ScrollView
                  contentContainerStyle={{ gap: 10, paddingBottom: 100 }}
                  refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
                >
                  {items.length === 0 && <Text style={styles.empty}>No applications</Text>}
                  {/* One card for each application. */}
                  {items.map((a) => (
                    <Card key={a.id} app={a} onPress={() => router.push(`/application/${a.id}`)} />
                  ))}
                </ScrollView>
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* The two buttons at the bottom: Assistant and Add posting. */}
      <View style={styles.fabRow}>
        <Pressable style={[styles.fab, styles.fabSecondary]} onPress={() => router.push('/chat')}>
          <Text style={[styles.fabText, { color: colors.primary }]}>🤖 Assistant</Text>
        </Pressable>
        <Pressable style={styles.fab} onPress={() => router.push('/add')}>
          <Text style={styles.fabText}>+ Add posting</Text>
        </Pressable>
      </View>
    </View>
  );
}

// One card on the board. Tapping it opens the details.
function Card({ app, onPress }: { app: Application; onPress: () => void }) {
  // Days left until the deadline.
  const left = app.deadline ? daysUntil(app.deadline) : null;
  // What the user sees.
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      <Text style={styles.company}>{app.company}</Text>
      <Text style={styles.position}>{app.position}</Text>
      <View style={styles.meta}>
        {app.source && <Text style={styles.metaText}>{app.source}</Text>}
        {app.location && <Text style={styles.metaText}>📍 {app.location}</Text>}
      </View>
      {app.interview_at && (
        <Text style={styles.interview}>🗓 Interview {formatDate(app.interview_at)}</Text>
      )}
      {/* The deadline is shown only for Saved cards. It turns red in the last 3 days. */}
      {left !== null && app.stage === 'saved' && (
        <Text style={[styles.deadline, left <= 3 && { color: colors.danger }]}>
          ⏰ {left < 0 ? 'Deadline passed' : left === 0 ? 'Deadline today' : `${left} days left`}
        </Text>
      )}
    </Pressable>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  headerLink: { color: colors.primary, fontWeight: '600', fontSize: 15 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  bell: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -2,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.bg,
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E0E7FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.primary, fontWeight: '800', fontSize: 14 },
  greeting: { fontSize: 15, color: colors.muted, paddingHorizontal: 16, paddingBottom: 8 },
  error: { color: colors.danger, padding: 16 },
  columns: { paddingHorizontal: 16, gap: 12 },
  column: { backgroundColor: '#EBEDF3', borderRadius: 14, padding: 10, flex: 1 },
  columnHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10, paddingHorizontal: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  columnTitle: { fontSize: 15, fontWeight: '700', color: colors.text, flex: 1 },
  count: { fontSize: 13, fontWeight: '700', color: colors.muted },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 20, fontSize: 13 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 12,
    gap: 3,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  company: { fontSize: 15, fontWeight: '700', color: colors.text },
  position: { fontSize: 14, color: colors.text },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  metaText: { fontSize: 12, color: colors.muted },
  interview: { fontSize: 12, color: '#B45309', fontWeight: '600', marginTop: 4 },
  deadline: { fontSize: 12, color: colors.muted, fontWeight: '600', marginTop: 4 },
  fabRow: {
    position: 'absolute',
    bottom: 32,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  fabSecondary: { backgroundColor: colors.card, shadowColor: '#000', shadowOpacity: 0.12 },
  fab: {
    backgroundColor: colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 999,
    shadowColor: colors.primary,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  fabText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
