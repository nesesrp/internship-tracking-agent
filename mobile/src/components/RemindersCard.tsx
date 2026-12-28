// Reminder settings: on/off switches and a test notification.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, Switch, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { formatDateTime } from '@/lib/format';
import {
  askPermission,
  fetchReminders,
  getPrefs,
  permissionState,
  sendTestNotification,
  setPrefs,
  syncReminders,
  type PermissionState,
  type ReminderPrefs,
} from '@/lib/notifications';
import { colors } from '@/lib/theme';
import type { Reminder } from '@/lib/types';

// Show at most 5 reminders in the list.
const SHOWN = 5;

/** Reminder settings. `onChange` lets the parent reload after a switch is flipped. */
export function RemindersCard({ showUpcoming = true, onChange }: { showUpcoming?: boolean; onChange?: () => void }) {
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [prefs, setLocalPrefs] = useState<ReminderPrefs | null>(null);
  const [upcoming, setUpcoming] = useState<Reminder[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reads the permission, the settings and the coming reminders.
  const refresh = useCallback(async () => {
    try {
      const [perm, p] = await Promise.all([permissionState(), getPrefs()]);
      setPermission(perm);
      setLocalPrefs(p);
      setUpcoming(await fetchReminders());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load reminders');
    }
  }, []);

  // Read the settings again each time the screen opens.
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  // Saves the switch and sets the reminders on the phone again.
  async function toggle(key: keyof ReminderPrefs, value: boolean) {
    if (!prefs) return;
    // Change only this switch.
    const next = { ...prefs, [key]: value };
    setLocalPrefs(next);
    await setPrefs(next);
    await syncReminders().catch(() => {});
    await refresh();
    onChange?.();
  }

  // Asks for the notification permission.
  async function enable() {
    // If the user says no, show the warning.
    const granted = await askPermission();
    if (!granted) {
      setPermission(await permissionState());
      return;
    }
    // Set the reminders and show how many there are.
    const n = await syncReminders();
    setMessage(`Reminders on ✓ ${n} scheduled`);
    await refresh();
  }

  // Sends a test notification after 5 seconds.
  async function test() {
    setMessage(null);
    if (!(await askPermission())) return setPermission(await permissionState());
    await sendTestNotification(upcoming[0]);
    setMessage('A test notification arrives in 5 seconds. You can lock the screen or leave the app.');
  }

  if (permission === null || prefs === null) return null;

  if (permission === 'unsupported') {
    return (
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Reminders</Text>
        <Text style={styles.small}>Notifications work in the iOS / Android app, not in the browser.</Text>
      </View>
    );
  }

  // What the user sees.
  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>Reminder settings</Text>

      {permission !== 'granted' && (
        <View style={styles.warn}>
          <Text style={styles.warnText}>
            {permission === 'denied'
              ? 'Notifications are turned off for this app. Turn them on in Settings to get reminders.'
              : 'Allow notifications to be reminded about interviews and deadlines.'}
          </Text>
          {permission === 'denied' ? (
            <Button title="Open Settings" variant="ghost" onPress={() => Linking.openSettings()} />
          ) : (
            <Button title="Turn on reminders" onPress={enable} />
          )}
        </View>
      )}

      <ToggleRow
        title="Interviews"
        subtitle="1 day and 1 hour before"
        value={prefs.interviews}
        onChange={(v) => toggle('interviews', v)}
      />
      <ToggleRow
        title="Application deadlines"
        subtitle="3 days, 1 day before and on the day, at 09:00 (Saved postings only)"
        value={prefs.deadlines}
        onChange={(v) => toggle('deadlines', v)}
      />

      {message && <Text style={styles.success}>{message}</Text>}
      {error && <Text style={styles.error}>{error}</Text>}

      {showUpcoming && (
        <>
          <Text style={[styles.sectionTitle, { marginTop: 4 }]}>Coming up</Text>
          {upcoming.length === 0 ? (
            <Text style={styles.small}>No reminders coming up.</Text>
          ) : (
            upcoming.slice(0, SHOWN).map((r) => (
              <View key={r.id} style={styles.reminder}>
                <Text style={styles.when}>{formatDateTime(r.fire_at)}</Text>
                <Text style={styles.reminderTitle}>{r.title}</Text>
                <Text style={styles.reminderBody}>{r.body}</Text>
              </View>
            ))
          )}
          {upcoming.length > SHOWN && <Text style={styles.small}>+{upcoming.length - SHOWN} more</Text>}
        </>
      )}

      <Button title="Send a test notification" variant="ghost" onPress={test} />
    </View>
  );
}

// One line with a switch.
function ToggleRow(props: { title: string; subtitle: string; value: boolean; onChange: (v: boolean) => void }) {
  // What the user sees.
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.toggleTitle}>{props.title}</Text>
        <Text style={styles.small}>{props.subtitle}</Text>
      </View>
      <Switch value={props.value} onValueChange={props.onChange} trackColor={{ true: colors.primary }} />
    </View>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 18, gap: 12 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  small: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  warn: { backgroundColor: '#FEF3C7', borderRadius: 12, padding: 12, gap: 8 },
  warnText: { fontSize: 13, color: '#92400E', lineHeight: 18 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  reminder: { backgroundColor: colors.bg, borderRadius: 12, padding: 12, gap: 2 },
  when: { fontSize: 12, fontWeight: '700', color: colors.primary },
  reminderTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  reminderBody: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  success: { color: '#15803D', fontWeight: '600' },
  error: { color: colors.danger },
});
