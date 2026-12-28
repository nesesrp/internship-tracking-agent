// Profile screen: statistics, personal details, password and account.
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { api } from '@/lib/api';
import { SKIP_LOGIN, useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { colors, stageInfo } from '@/lib/theme';
import { STAGES, type Profile } from '@/lib/types';

// A message under a form: success (ok) or error.
type Msg = { ok: boolean; text: string } | null;

/** "a, b , ,c" -> ["a", "b", "c"] */
function splitList(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The backend keeps one full name; the last word is the last name ("Ayşe Nur Kaya" -> "Ayşe Nur" + "Kaya"). */
function splitName(full: string | null): { first: string; last: string } {
  // Split the name into words.
  const parts = (full ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { first: parts[0] ?? '', last: '' };
  return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] };
}

// First letters for the round picture, for example DK.
function initials(name: string | null, email: string): string {
  const { first, last } = splitName(name);
  // First letters of the name. Without a name, use the email.
  const letters = first ? first[0] + (last[0] ?? '') : email.slice(0, 2);
  return letters.toLocaleUpperCase('tr');
}

// Takes the text out of an error.
const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

// Each part of the page has its own states below.
export default function ProfileScreen() {
  // Used to go to another screen.
  const router = useRouter();
  const { signOut, refreshUser } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // personal information
  const [editingPersonal, setEditingPersonal] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [emailPw, setEmailPw] = useState('');
  const [personalBusy, setPersonalBusy] = useState(false);
  const [personalMsg, setPersonalMsg] = useState<Msg>(null);

  // education & goals
  const [editingEdu, setEditingEdu] = useState(false);
  const [university, setUniversity] = useState('');
  const [department, setDepartment] = useState('');
  const [gradYear, setGradYear] = useState('');
  const [roles, setRoles] = useState('');
  const [locations, setLocations] = useState('');
  const [eduBusy, setEduBusy] = useState(false);
  const [eduMsg, setEduMsg] = useState<Msg>(null);

  // password
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [repeatPw, setRepeatPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<Msg>(null);

  // delete account
  const [deleting, setDeleting] = useState(false);
  const [deletePw, setDeletePw] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteMsg, setDeleteMsg] = useState<Msg>(null);

  // reload when coming back (e.g. after uploading a CV)
  useFocusEffect(
    useCallback(() => {
      api
        .profile()
        .then((p) => {
          setProfile(p);
          setLoadError(null);
        })
        .catch((e) => setLoadError(errorText(e, 'Could not load profile')));
    }, []),
  );

  // ---------------------------------------------------------------- personal information
  // Opens the form with the current values.
  function startPersonal(p: Profile) {
    const { first, last } = splitName(p.full_name);
    setFirstName(first);
    setLastName(last);
    setEmail(p.email);
    setEmailPw('');
    setPersonalMsg(null);
    setEditingPersonal(true);
  }

  // The password is asked only if the email is changed.
  const emailChanged = !!profile && email.trim().toLowerCase() !== profile.email;

  // Saves the name and the email.
  async function savePersonal() {
    if (!profile) return;
    if (!firstName.trim()) return setPersonalMsg({ ok: false, text: 'First name is required.' });
    if (emailChanged && !emailPw) {
      return setPersonalMsg({ ok: false, text: 'Enter your password to change your email.' });
    }
    setPersonalBusy(true);
    setPersonalMsg(null);
    try {
      // email first: if the password is wrong, nothing is changed
      if (emailChanged) await api.changeEmail(email.trim(), emailPw);
      // Save the name and show the new profile.
      const p = await api.updateProfile({ full_name: `${firstName.trim()} ${lastName.trim()}`.trim() });
      setProfile(p);
      setEditingPersonal(false);
      setPersonalMsg({ ok: true, text: 'Saved ✓' });
      await refreshUser(); // greeting and avatar on the board
    } catch (e) {
      setPersonalMsg({ ok: false, text: errorText(e, 'Could not save') });
    } finally {
      setPersonalBusy(false);
    }
  }

  // ---------------------------------------------------------------- education & goals
  // Opens the education and goals form.
  function startEdu(p: Profile) {
    setUniversity(p.university ?? '');
    setDepartment(p.department ?? '');
    setGradYear(p.graduation_year ? String(p.graduation_year) : '');
    setRoles(p.target_roles.join(', '));
    setLocations(p.preferred_locations.join(', '));
    setEduMsg(null);
    setEditingEdu(true);
  }

  // Saves the school and the goals. The assistant uses them for advice.
  async function saveEdu() {
    // The year must be a number between 1990 and 2100.
    const year = gradYear.trim() ? Number(gradYear.trim()) : null;
    if (year !== null && (!Number.isInteger(year) || year < 1990 || year > 2100)) {
      return setEduMsg({ ok: false, text: 'Graduation year should look like 2027.' });
    }
    setEduBusy(true);
    setEduMsg(null);
    try {
      // Send the form to the backend.
      const p = await api.updateProfile({
        university,
        department,
        graduation_year: year,
        target_roles: splitList(roles),
        preferred_locations: splitList(locations),
      });
      setProfile(p);
      setEditingEdu(false);
      setEduMsg({ ok: true, text: 'Saved ✓' });
    } catch (e) {
      setEduMsg({ ok: false, text: errorText(e, 'Could not save') });
    } finally {
      setEduBusy(false);
    }
  }

  // ---------------------------------------------------------------- password
  // Checks the new password and sends it to the backend.
  async function changePassword() {
    if (!currentPw) return setPwMsg({ ok: false, text: 'Enter your current password.' });
    if (newPw.length < 8) return setPwMsg({ ok: false, text: 'New password needs at least 8 characters.' });
    if (newPw !== repeatPw) return setPwMsg({ ok: false, text: 'The new passwords do not match.' });
    setPwBusy(true);
    setPwMsg(null);
    try {
      await api.changePassword(currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      setRepeatPw('');
      setPwMsg({ ok: true, text: 'Password changed ✓' });
    } catch (e) {
      setPwMsg({ ok: false, text: errorText(e, 'Could not change password') });
    } finally {
      setPwBusy(false);
    }
  }

  // ---------------------------------------------------------------- delete account
  // Asks one more time before deleting.
  function confirmDelete() {
    if (!deletePw) return setDeleteMsg({ ok: false, text: 'Enter your password first.' });
    Alert.alert(
      'Delete account?',
      'Your applications, CV, interview preps and profile will be deleted permanently. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: deleteAccount },
      ],
    );
  }

  // Deletes the account, logs out and goes to the login screen.
  async function deleteAccount() {
    setDeleteBusy(true);
    try {
      await api.deleteAccount(deletePw);
      await signOut();
      router.replace('/login');
    } catch (e) {
      setDeleteMsg({ ok: false, text: errorText(e, 'Could not delete account') });
    } finally {
      setDeleteBusy(false);
    }
  }

  if (!profile) {
    return loadError ? (
      <Text style={[styles.error, { padding: 16 }]}>{loadError}</Text>
    ) : (
      <ActivityIndicator style={{ marginTop: 40 }} />
    );
  }

  // Values for the page.
  const { stats } = profile;
  const name = splitName(profile.full_name);
  const study = [profile.university, profile.department].filter(Boolean).join(' · ');

  // What the user sees.
  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      {/* ---------- who ---------- */}
      <View style={[styles.card, { alignItems: 'center' }]}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials(profile.full_name, profile.email)}</Text>
        </View>
        <Text style={styles.name}>{profile.full_name || 'No name yet'}</Text>
        <Text style={styles.muted}>{profile.email}</Text>
        {study ? (
          <Text style={styles.study}>
            🎓 {study}
            {profile.graduation_year ? ` · ${profile.graduation_year}` : ''}
          </Text>
        ) : null}
        <Text style={styles.small}>Member since {formatDate(profile.member_since)}</Text>
      </View>

      {/* ---------- stats (computed by the backend, no AI) ---------- */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Application stats</Text>
        <View style={styles.statRow}>
          <Stat value={String(stats.total)} label="Total" />
          <Stat value={stats.interview_rate === null ? '–' : `${stats.interview_rate}%`} label="Interview rate" />
          <Stat value={String(stats.upcoming_interviews)} label="Upcoming interviews" />
        </View>
        <View style={styles.stageRow}>
          {STAGES.map((s) => (
            <View key={s} style={[styles.stagePill, { backgroundColor: stageInfo[s].bg }]}>
              <Text style={[styles.stagePillText, { color: stageInfo[s].color }]}>
                {stageInfo[s].label} {stats.by_stage[s]}
              </Text>
            </View>
          ))}
        </View>
        <Text style={styles.small}>Interview rate = sent applications that reached interview or offer.</Text>
      </View>

      {/* ---------- CV ---------- */}
      <Pressable
        style={({ pressed }) => [styles.card, styles.row, pressed && { opacity: 0.85 }]}
        onPress={() => router.push('/cv')}
      >
        <Text style={{ fontSize: 26 }}>📄</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle}>My CV</Text>
          <Text style={styles.muted}>
            {profile.has_cv && profile.cv_updated_at
              ? `Updated ${formatDate(profile.cv_updated_at)}`
              : 'Not added yet: needed for CV match and tailored CV'}
          </Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </Pressable>

      {/* ---------- personal information ---------- */}
      <Section title="Personal information" onEdit={editingPersonal ? undefined : () => startPersonal(profile)}>
        <Message msg={personalMsg} />
        {editingPersonal ? (
          <>
            <Field label="First name" value={firstName} onChangeText={setFirstName} placeholder="Deniz" />
            <Field label="Last name" value={lastName} onChangeText={setLastName} placeholder="Kaya" />
            <Field
              label="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
            />
            {emailChanged && (
              <Field
                label="Current password (needed to change your email)"
                value={emailPw}
                onChangeText={setEmailPw}
                secureTextEntry
              />
            )}
            <Button title="Save" onPress={savePersonal} loading={personalBusy} />
            <Button title="Cancel" variant="ghost" onPress={() => setEditingPersonal(false)} />
          </>
        ) : (
          <>
            <Info label="First name" value={name.first || null} />
            <Info label="Last name" value={name.last || null} />
            <Info label="Email" value={profile.email} />
          </>
        )}
      </Section>

      {/* ---------- education & goals ---------- */}
      <Section title="Education & goals" onEdit={editingEdu ? undefined : () => startEdu(profile)}>
        <Message msg={eduMsg} />
        {editingEdu ? (
          <>
            <Field label="University" value={university} onChangeText={setUniversity} placeholder="e.g. Ankara University" />
            <Field label="Department" value={department} onChangeText={setDepartment} placeholder="e.g. Computer Engineering" />
            <Field
              label="Graduation year"
              value={gradYear}
              onChangeText={setGradYear}
              placeholder="2027"
              keyboardType="number-pad"
              maxLength={4}
            />
            <Field
              label="Target roles (comma separated)"
              value={roles}
              onChangeText={setRoles}
              placeholder="Backend Intern, Data Analyst Intern"
            />
            <Field
              label="Preferred locations (comma separated)"
              value={locations}
              onChangeText={setLocations}
              placeholder="Istanbul, Remote"
            />
            <Button title="Save" onPress={saveEdu} loading={eduBusy} />
            <Button title="Cancel" variant="ghost" onPress={() => setEditingEdu(false)} />
          </>
        ) : (
          <>
            <Info label="University" value={profile.university} />
            <Info label="Department" value={profile.department} />
            <Info label="Graduation year" value={profile.graduation_year ? String(profile.graduation_year) : null} />
            <Chips label="Target roles" items={profile.target_roles} />
            <Chips label="Preferred locations" items={profile.preferred_locations} />
            <Text style={styles.small}>The assistant uses these details to personalise its advice.</Text>
          </>
        )}
      </Section>

      {/* ---------- password ---------- */}
      <Section title="Password">
        <Message msg={pwMsg} />
        <Field label="Current password" value={currentPw} onChangeText={setCurrentPw} secureTextEntry />
        <Field label="New password (min. 8 characters)" value={newPw} onChangeText={setNewPw} secureTextEntry />
        <Field label="Repeat new password" value={repeatPw} onChangeText={setRepeatPw} secureTextEntry />
        <Button title="Change password" onPress={changePassword} loading={pwBusy} />
      </Section>

      {/* ---------- account ---------- */}
      <Section title="Account">
        {!SKIP_LOGIN && (
          <Button
            title="Log out"
            variant="ghost"
            onPress={async () => {
              await signOut();
              router.replace('/login');
            }}
          />
        )}
        <Message msg={deleteMsg} />
        {deleting ? (
          <>
            <Text style={styles.small}>
              Deletes your account and everything stored for it: applications, CV, interview preps and AI results
              (KVKK right to erasure).
            </Text>
            <Field label="Password" value={deletePw} onChangeText={setDeletePw} secureTextEntry />
            <Button title="Delete permanently" variant="danger" onPress={confirmDelete} loading={deleteBusy} />
            <Button title="Cancel" variant="ghost" onPress={() => setDeleting(false)} />
          </>
        ) : (
          <Button
            title="Delete account"
            variant="danger"
            onPress={() => {
              setDeletePw('');
              setDeleteMsg(null);
              setDeleting(true);
            }}
          />
        )}
      </Section>
    </ScrollView>
  );
}

// A box with a title and an optional Edit button.
function Section({ title, onEdit, children }: { title: string; onEdit?: () => void; children: ReactNode }) {
  // What the user sees.
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={[styles.sectionTitle, { flex: 1 }]}>{title}</Text>
        {onEdit && (
          <Pressable hitSlop={10} onPress={onEdit}>
            <Text style={styles.link}>Edit</Text>
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

// Shows a green or red message.
function Message({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <Text style={msg.ok ? styles.success : styles.error}>{msg.text}</Text>;
}

// One number in the statistics.
function Stat({ value, label }: { value: string; label: string }) {
  // What the user sees.
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

// One line with a label and a value.
function Info({ label, value }: { label: string; value: string | null }) {
  // What the user sees.
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, !value && { color: colors.muted }]}>{value || 'Not set'}</Text>
    </View>
  );
}

// Small boxes for lists, for example target roles.
function Chips({ label, items }: { label: string; items: string[] }) {
  // What the user sees.
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.infoLabel}>{label}</Text>
      {items.length === 0 ? (
        <Text style={[styles.infoValue, { color: colors.muted, textAlign: 'left' }]}>Not set</Text>
      ) : (
        <View style={styles.chipRow}>
          {items.map((t) => (
            <View key={t} style={styles.chip}>
              <Text style={styles.chipText}>{t}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 18, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#E0E7FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 28, fontWeight: '800', color: colors.primary },
  name: { fontSize: 20, fontWeight: '800', color: colors.text },
  study: { fontSize: 14, color: colors.text, textAlign: 'center' },
  muted: { fontSize: 13, color: colors.muted },
  small: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  statRow: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: colors.bg, borderRadius: 12, paddingVertical: 12, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 22, fontWeight: '800', color: colors.text },
  statLabel: { fontSize: 11, color: colors.muted, textAlign: 'center' },
  stageRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stagePill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  stagePillText: { fontSize: 12, fontWeight: '700' },
  rowTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  chevron: { fontSize: 24, color: colors.muted },
  link: { color: colors.primary, fontWeight: '600' },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  infoLabel: { fontSize: 13, fontWeight: '600', color: colors.muted },
  infoValue: { fontSize: 14, color: colors.text, flexShrink: 1, textAlign: 'right' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: '#EEF0FF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  chipText: { fontSize: 13, color: colors.text, fontWeight: '600' },
  success: { color: '#15803D', fontWeight: '600' },
  error: { color: colors.danger },
});
