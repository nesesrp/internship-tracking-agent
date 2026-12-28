// Notifications on the phone.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { api } from './api';
import type { Reminder } from './types';

/**
 * Local notifications for interviews and deadlines.
 * The backend decides what to remind and when (GET /reminders); this file only schedules that
 * list on the phone. Local notifications fire even when the app is closed and need no push server.
 */

// Notifications do not work in the browser.
export const notificationsSupported = Platform.OS !== 'web';

// The settings are saved on the phone with this name.
const PREFS_KEY = 'reminder_prefs';

// Two switches: interviews and deadlines.
export interface ReminderPrefs {
  interviews: boolean;
  deadlines: boolean;
}

// Both are on at the start.
const DEFAULT_PREFS: ReminderPrefs = { interviews: true, deadlines: true };

// How a notification is shown.
if (notificationsSupported) {
  // also show the banner when the app is open
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

// Time zone of the phone, for example Europe/Istanbul.
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Istanbul';
}

// Reads the on/off settings from the phone.
export async function getPrefs(): Promise<ReminderPrefs> {
  // If nothing is saved, use the default settings.
  const raw = await AsyncStorage.getItem(PREFS_KEY);
  return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
}

// Saves the on/off settings.
export async function setPrefs(prefs: ReminderPrefs) {
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

// Possible answers for the permission.
export type PermissionState = 'granted' | 'denied' | 'undetermined' | 'unsupported';

// Did the user allow notifications?
export async function permissionState(): Promise<PermissionState> {
  if (!notificationsSupported) return 'unsupported';
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  if (granted) return 'granted';
  return canAskAgain ? 'undetermined' : 'denied';
}

/** Shows the system permission prompt the first time; afterwards just reports the answer. */
export async function askPermission(): Promise<boolean> {
  if (!notificationsSupported) return false;
  // Do not ask again if the user already answered.
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const { granted } = await Notifications.requestPermissionsAsync();
  return granted;
}

/** Upcoming reminders from the backend, filtered by the user's switches. */
export async function fetchReminders(): Promise<Reminder[]> {
  const prefs = await getPrefs();
  if (!prefs.interviews && !prefs.deadlines) return [];
  return api.reminders(deviceTimeZone(), prefs);
}

// ---------------------------------------------------------------- in-app list
// The last visit is saved with this name.
const SEEN_KEY = 'notifications_seen_at';
// The list shows the last 7 days.
export const INBOX_DAYS = 7;

// Content of the notifications screen.
export interface Inbox {
  recent: Reminder[]; // already went out, newest first
  upcoming: Reminder[]; // still to come, soonest first
  unread: number;
  seenAt: number; // ms; recent items after this are new
}

/** Reminders of the last week plus the upcoming ones, for the 🔔 screen and its badge. */
export async function fetchInbox(): Promise<Inbox> {
  const prefs = await getPrefs();
  const all =
    prefs.interviews || prefs.deadlines ? await api.reminders(deviceTimeZone(), prefs, INBOX_DAYS) : [];
  const now = Date.now();
  // When did the user last open the list?
  const seenAt = Number((await AsyncStorage.getItem(SEEN_KEY)) ?? 0);
  // Reminders that already arrived, newest first.
  const recent = all.filter((r) => Date.parse(r.fire_at) <= now).reverse();
  // Reminders that will come later.
  const upcoming = all.filter((r) => Date.parse(r.fire_at) > now);
  // Count the reminders after the last visit.
  const unread = recent.filter((r) => Date.parse(r.fire_at) > seenAt).length;
  return { recent, upcoming, unread, seenAt };
}

// Remembers when the list was opened. Newer items are unread.
export async function markInboxSeen() {
  await AsyncStorage.setItem(SEEN_KEY, String(Date.now()));
}

/**
 * Replaces all scheduled reminders with the current list. Safe to call often: called when the
 * board loads, so a changed stage or date is picked up right away. Returns how many are scheduled.
 */
export async function syncReminders(): Promise<number> {
  if (!notificationsSupported) return 0;
  if ((await permissionState()) !== 'granted') return 0;
  // Get the new list from the backend.
  const reminders = await fetchReminders();
  // Delete the old list first, then set the new one.
  await Notifications.cancelAllScheduledNotificationsAsync();
  const now = Date.now();
  // Count how many are set.
  let count = 0;
  for (const r of reminders) {
    // Skip reminders whose time has passed.
    const date = new Date(r.fire_at);
    if (date.getTime() <= now) continue;
    // The phone keeps it and shows it at the right time.
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { title: r.title, body: r.body, data: { applicationId: r.application_id } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
    });
    count++;
  }
  return count;
}

/** For the demo: the next reminder (or a sample one) arrives in a few seconds. */
export async function sendTestNotification(sample?: Reminder) {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: sample?.title ?? 'Reminders are on 🔔',
      body: sample?.body ?? 'You will be reminded about interviews and application deadlines.',
      data: sample ? { applicationId: sample.application_id } : {},
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5 },
  });
}
