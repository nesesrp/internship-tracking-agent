// CV match and tailored CV for one posting. There are two tabs.
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { api } from '@/lib/api';
import { shareTailoredCv, tailoredCvText } from '@/lib/cvPdf';
import { colors } from '@/lib/theme';
import type { Application, Cv, CvMatch, TailoredCv } from '@/lib/types';


// The CV match screen.
export default function CvMatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // The number comes as text, so turn it into a real number.
  const appId = Number(id);
  // Used to go to another screen.
  const router = useRouter();
  const [app, setApp] = useState<Application | null>(null);
  const [cv, setCv] = useState<Cv | null>(null);
  const [match, setMatch] = useState<CvMatch | null>(null);
  const [tailored, setTailored] = useState<TailoredCv | null>(null);
  // Which tab is open.
  const [tab, setTab] = useState<'match' | 'tailored'>('match');
  // Language of the AI answers.
  const language = 'en'; // the app is English; AI output too, whatever the posting's language
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Gets the application, the CV and the saved results at the same time.
  async function load() {
    try {
      const [a, c, m, t] = await Promise.all([
        api.getApplication(appId),
        api.getCv(),
        api.cvMatch(appId),
        api.tailoredCv(appId),
      ]);
      setApp(a);
      setCv(c);
      setMatch(m);
      setTailored(t);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load');
    } finally {
      setLoading(false);
    }
  }

  // Load everything when the screen opens.
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId]);

  // Asks the backend for a new match or a new tailored CV.
  async function run(kind: 'match' | 'tailored') {
    setBusy(true);
    setError(null);
    try {
      if (kind === 'match') setMatch(await api.createCvMatch(appId, language));
      else setTailored(await api.createTailoredCv(appId, language));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  // Makes a PDF of the tailored CV and opens the share menu.
  async function exportPdf() {
    if (!tailored) return;
    try {
      await shareTailoredCv(tailored);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the PDF');
    }
  }

  if (loading) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!app) return <Text style={styles.error}>{error}</Text>;


  // What the user sees.
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Stack.Screen options={{ title: `${app.company} · CV` }} />

      {/* Without a CV, the user is sent to the CV screen first. */}
      {!cv ? (
        <View style={styles.card}>
          <Text style={styles.bigIcon}>📄</Text>
          <Text style={styles.title}>Add your CV first</Text>
          <Text style={styles.muted}>Upload your CV once; then you can match and tailor it for every posting.</Text>
          <Button title="Go to My CV" onPress={() => router.push('/cv')} />
        </View>
      ) : (
        <>
          <View style={styles.tabs}>
            {(
              [
                ['match', '📊 Match'],
                ['tailored', '✨ Tailored CV'],
              ] as const
            ).map(([key, label]) => (
              <Pressable key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.tabActive]}>
                <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {!app.description && (
            <Text style={styles.warning}>
              ⚠️ No posting text on this application, so results are based on the position title only.
            </Text>
          )}
          {error && <Text style={styles.error}>{error}</Text>}

          {tab === 'match' ? (
            match ? (
              <MatchView match={match} />
            ) : (
              <Empty
                icon="📊"
                title="How well do you match?"
                text="The agent lists what this posting asks for and checks each item against your CV. The score is calculated from that list."
              />
            )
          ) : tailored ? (
            <TailoredView cv={tailored} />
          ) : (
            <Empty
              icon="✨"
              title="A CV for this posting"
              text="The agent reorders and rewrites your CV for this posting, using only what is already in your CV, and explains every change."
            />
          )}

          <View style={[styles.card, { gap: 12 }]}>
            {tab === 'match' ? (
              <Button title={match ? 'Check again' : 'Check my match'} onPress={() => run('match')} loading={busy} variant={match ? 'ghost' : 'primary'} />
            ) : (
              <>
                {tailored && <Button title="Share as PDF" onPress={exportPdf} />}
                {tailored && (
                  <Button title="Share as text" variant="ghost" onPress={() => Share.share({ message: tailoredCvText(tailored) })} />
                )}
                <Button
                  title={tailored ? 'Create again' : 'Create tailored CV'}
                  onPress={() => run('tailored')}
                  loading={busy}
                  variant={tailored ? 'ghost' : 'primary'}
                />
              </>
            )}
            {busy && <Text style={styles.hint}>This can take a few seconds…</Text>}
          </View>
        </>
      )}
    </ScrollView>
  );
}

// Shown when there is no result yet.
function Empty({ icon, title, text }: { icon: string; title: string; text: string }) {
  // What the user sees.
  return (
    <View style={styles.card}>
      <Text style={styles.bigIcon}>{icon}</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

// Green for a high score, orange for a middle one, red for a low one.
function scoreColor(score: number) {
  if (score >= 75) return '#15803D';
  if (score >= 50) return '#B45309';
  return '#B91C1C';
}

// First tab: the score, missing skills and skills that are in the CV.
function MatchView({ match }: { match: CvMatch }) {
  // Requirements that are in the CV.
  const have = match.requirements.filter((r) => r.in_cv);
  // Requirements that are not in the CV.
  const missing = match.requirements.filter((r) => !r.in_cv);
  // What the user sees.
  return (
    <>
      <View style={[styles.card, styles.scoreCard]}>
        <View style={[styles.scoreCircle, { borderColor: scoreColor(match.score) }]}>
          <Text style={[styles.score, { color: scoreColor(match.score) }]}>{match.score}</Text>
          <Text style={styles.scoreLabel}>/ 100</Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.cardTitle}>
            {have.length} of {match.requirements.length} requirements in your CV
          </Text>
          <Text style={styles.body}>{match.summary}</Text>
        </View>
      </View>

      {missing.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Missing ✗</Text>
          {missing.map((r) => (
            <View key={r.skill} style={styles.req}>
              <Text style={styles.reqTitle}>
                ✗ {r.skill} <Text style={styles.badge}>{r.importance === 'required' ? 'required' : 'nice to have'}</Text>
              </Text>
              {!!r.how_to_close && <Text style={styles.reqText}>💡 {r.how_to_close}</Text>}
            </View>
          ))}
        </View>
      )}

      {have.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>In your CV ✓</Text>
          {have.map((r) => (
            <View key={r.skill} style={styles.req}>
              <Text style={[styles.reqTitle, { color: '#15803D' }]}>✓ {r.skill}</Text>
              {!!r.evidence && <Text style={styles.reqText}>{r.evidence}</Text>}
            </View>
          ))}
        </View>
      )}

      {match.strengths.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Your strengths for this role</Text>
          {match.strengths.map((s) => (
            <Text key={s} style={styles.body}>
              • {s}
            </Text>
          ))}
        </View>
      )}
    </>
  );
}

// Second tab: the new CV.
function TailoredView({ cv }: { cv: TailoredCv }) {
  // What the user sees.
  return (
    <>
      {/* Skills that are not in the old CV. The backend finds them. */}
      {cv.warnings.length > 0 && (
        <Text style={styles.warning}>
          ⚠️ Check these skills, they don't appear in your original CV: {cv.warnings.join(', ')}. Remove them if
          you don't have them.
        </Text>
      )}

      <View style={[styles.card, styles.paper]}>
        <Text style={styles.cvName}>{cv.name}</Text>
        <Text style={styles.cvHeadline}>{cv.headline}</Text>
        <Text style={styles.cvContact}>{cv.contact}</Text>
        <CvSection title="Profile">
          <Text style={styles.body}>{cv.summary}</Text>
        </CvSection>
        {cv.skills.length > 0 && (
          <CvSection title="Skills">
            <View style={styles.skills}>
              {cv.skills.map((s) => (
                <View key={s} style={[styles.skill, cv.warnings.includes(s) && styles.skillWarn]}>
                  <Text style={styles.skillText}>{s}</Text>
                </View>
              ))}
            </View>
          </CvSection>
        )}
        {cv.experience.length > 0 && (
          <CvSection title="Experience">
            {cv.experience.map((e, i) => (
              <View key={i} style={{ gap: 2 }}>
                <Text style={styles.itemTitle}>
                  {e.title}
                  {e.organization ? ` · ${e.organization}` : ''} <Text style={styles.period}>{e.period}</Text>
                </Text>
                {e.bullets.map((b, j) => (
                  <Text key={j} style={styles.bullet}>
                    • {b}
                  </Text>
                ))}
              </View>
            ))}
          </CvSection>
        )}
        {cv.projects.length > 0 && (
          <CvSection title="Projects">
            {cv.projects.map((p, i) => (
              <View key={i} style={{ gap: 2 }}>
                <Text style={styles.itemTitle}>{p.name}</Text>
                {p.bullets.map((b, j) => (
                  <Text key={j} style={styles.bullet}>
                    • {b}
                  </Text>
                ))}
              </View>
            ))}
          </CvSection>
        )}
        {cv.education.length > 0 && (
          <CvSection title="Education">
            {cv.education.map((e, i) => (
              <Text key={i} style={styles.itemTitle}>
                {e.school} <Text style={styles.period}>· {e.degree} · {e.period}</Text>
              </Text>
            ))}
          </CvSection>
        )}
        {cv.other.length > 0 && (
          <CvSection title="Other">
            {cv.other.map((o, i) => (
              <Text key={i} style={styles.bullet}>
                • {o}
              </Text>
            ))}
          </CvSection>
        )}
      </View>

      {cv.changes.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>What changed and why</Text>
          {cv.changes.map((c, i) => (
            <View key={i} style={styles.req}>
              <Text style={styles.reqTitle}>✏️ {c.change}</Text>
              <Text style={styles.reqText}>{c.reason}</Text>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

// One part of the CV with its title.
function CvSection({ title, children }: { title: string; children: React.ReactNode }) {
  // What the user sees.
  return (
    <View style={{ gap: 6, marginTop: 10 }}>
      <Text style={styles.cvSectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 48, maxWidth: 720, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: colors.card, borderRadius: 14, padding: 16, gap: 8 },
  bigIcon: { fontSize: 36, textAlign: 'center' },
  title: { fontSize: 19, fontWeight: '800', color: colors.text, textAlign: 'center' },
  muted: { fontSize: 14, color: colors.muted, textAlign: 'center', lineHeight: 20 },
  hint: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  error: { color: colors.danger, textAlign: 'center' },
  warning: { fontSize: 13, color: '#92400E', backgroundColor: '#FFFBEB', padding: 12, borderRadius: 12, lineHeight: 19 },
  tabs: { flexDirection: 'row', backgroundColor: '#E5E7EF', borderRadius: 12, padding: 4 },
  tab: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  tabActive: { backgroundColor: colors.card },
  tabText: { fontWeight: '600', color: colors.muted },
  tabTextActive: { color: colors.text },
  scoreCard: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  scoreCircle: { width: 84, height: 84, borderRadius: 42, borderWidth: 6, alignItems: 'center', justifyContent: 'center' },
  score: { fontSize: 26, fontWeight: '800' },
  scoreLabel: { fontSize: 11, color: colors.muted, marginTop: -2 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  body: { fontSize: 14, color: colors.text, lineHeight: 20 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  req: { gap: 2, paddingVertical: 4 },
  reqTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  reqText: { fontSize: 13, color: colors.muted, lineHeight: 19 },
  badge: { fontSize: 11, fontWeight: '600', color: colors.muted },
  paper: { borderWidth: 1, borderColor: colors.border },
  cvName: { fontSize: 22, fontWeight: '800', color: colors.text },
  cvHeadline: { fontSize: 14, fontWeight: '600', color: colors.primary },
  cvContact: { fontSize: 12, color: colors.muted },
  cvSectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 3,
  },
  skills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  skill: { backgroundColor: '#EEF2FF', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  skillWarn: { backgroundColor: '#FEF3C7' },
  skillText: { fontSize: 12, fontWeight: '600', color: '#3730A3' },
  itemTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  period: { fontSize: 12, fontWeight: '400', color: colors.muted },
  bullet: { fontSize: 13, color: colors.text, lineHeight: 19 },
});
