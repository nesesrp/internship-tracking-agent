import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { Application, InterviewPrep, InterviewQuestion, QuestionCategory } from '@/lib/types';

const CATEGORY: Record<QuestionCategory, { label: string; icon: string }> = {
  technical: { label: 'Technical', icon: '💻' },
  behavioral: { label: 'Behavioral', icon: '🤝' },
  cv: { label: 'About your CV', icon: '📄' },
  role: { label: 'Role & motivation', icon: '🎯' },
  company: { label: 'Company', icon: '🏢' },
};
const ORDER: QuestionCategory[] = ['technical', 'behavioral', 'cv', 'role', 'company'];

export default function InterviewPrepScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const appId = Number(id);
  const [app, setApp] = useState<Application | null>(null);
  const [prep, setPrep] = useState<InterviewPrep | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [language, setLanguage] = useState<'tr' | 'en'>('tr');
  const [error, setError] = useState<string | null>(null);
  const [practiced, setPracticed] = useState<Set<number>>(new Set());

  useEffect(() => {
    Promise.all([api.getApplication(appId), api.interviewPrep(appId)])
      .then(([a, p]) => {
        setApp(a);
        setPrep(p);
        if (p) setLanguage(p.language);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load'))
      .finally(() => setLoading(false));
  }, [appId]);

  async function generate() {
    setGenerating(true);
    setError(null);
    try {
      setPrep(await api.generateInterviewPrep(appId, language));
      setPracticed(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not generate questions');
    } finally {
      setGenerating(false);
    }
  }

  function togglePracticed(index: number) {
    setPracticed((prev) => {
      const next = new Set(prev);
      next.has(index) ? next.delete(index) : next.add(index);
      return next;
    });
  }

  if (loading) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (!app) return <Text style={styles.error}>{error}</Text>;

  const languagePicker = (
    <View style={styles.langRow}>
      <Text style={styles.langLabel}>Language</Text>
      {(['tr', 'en'] as const).map((l) => (
        <Pressable
          key={l}
          onPress={() => setLanguage(l)}
          style={[styles.langChip, language === l && styles.langChipActive]}
        >
          <Text style={[styles.langText, language === l && { color: colors.primary }]}>
            {l === 'tr' ? 'Türkçe' : 'English'}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Stack.Screen options={{ title: `${app.company} · Interview prep` }} />

      {!prep ? (
        <View style={styles.empty}>
          <Text style={styles.emptyIcon}>🎯</Text>
          <Text style={styles.emptyTitle}>Get ready for {app.company}</Text>
          <Text style={styles.emptyText}>
            The agent reads the job posting and prepares likely interview questions, why they would be asked,
            tips for answering, and topics to review.
          </Text>
          {!app.description && (
            <Text style={styles.warning}>
              ⚠️ This application has no posting text, so questions will be based on the position title only.
            </Text>
          )}
          {languagePicker}
          <Button title="Prepare my interview" onPress={generate} loading={generating} />
          {generating && <Text style={styles.hint}>This can take a few seconds…</Text>}
          {error && <Text style={styles.error}>{error}</Text>}
        </View>
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.position}>{app.position}</Text>
            <Text style={styles.summary}>{prep.summary}</Text>
            {!prep.based_on_posting && (
              <Text style={styles.warning}>Based on the position title only (no posting text).</Text>
            )}
            <Text style={styles.progress}>
              Practiced {practiced.size} / {prep.questions.length} questions
            </Text>
          </View>

          {prep.focus_topics.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Topics to review</Text>
              <View style={styles.topics}>
                {prep.focus_topics.map((t) => (
                  <View key={t} style={styles.topic}>
                    <Text style={styles.topicText}>{t}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {ORDER.map((cat) => {
            const items = prep.questions
              .map((q, index) => ({ q, index }))
              .filter(({ q }) => q.category === cat);
            if (!items.length) return null;
            return (
              <View key={cat} style={{ gap: 8 }}>
                <Text style={styles.groupTitle}>
                  {CATEGORY[cat].icon} {CATEGORY[cat].label}
                </Text>
                {items.map(({ q, index }) => (
                  <QuestionCard
                    key={index}
                    q={q}
                    practiced={practiced.has(index)}
                    onTogglePracticed={() => togglePracticed(index)}
                  />
                ))}
              </View>
            );
          })}

          {prep.questions_to_ask.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Questions you can ask them</Text>
              {prep.questions_to_ask.map((q) => (
                <Text key={q} style={styles.bullet}>
                  • {q}
                </Text>
              ))}
            </View>
          )}

          <View style={[styles.card, { gap: 12 }]}>
            <Text style={styles.hint}>Prepared {formatDateTime(prep.created_at)}</Text>
            {languagePicker}
            <Button title="Regenerate" variant="ghost" onPress={generate} loading={generating} />
            {error && <Text style={styles.error}>{error}</Text>}
          </View>
        </>
      )}
    </ScrollView>
  );
}

function QuestionCard({
  q,
  practiced,
  onTogglePracticed,
}: {
  q: InterviewQuestion;
  practiced: boolean;
  onTogglePracticed: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.question, practiced && styles.questionDone]}>
      <Pressable onPress={() => setOpen(!open)} style={styles.questionHeader}>
        <Text style={styles.questionText}>{q.question}</Text>
        <Text style={styles.chevron}>{open ? '−' : '+'}</Text>
      </Pressable>
      {open && (
        <View style={styles.answer}>
          <Text style={styles.answerLabel}>Why they ask</Text>
          <Text style={styles.answerText}>{q.why}</Text>
          <Text style={styles.answerLabel}>How to answer</Text>
          <Text style={styles.answerText}>{q.tip}</Text>
          <Pressable onPress={onTogglePracticed} style={styles.practiceBtn}>
            <Text style={styles.practiceText}>{practiced ? '✓ Practiced' : 'Mark as practiced'}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48, maxWidth: 720, width: '100%', alignSelf: 'center' },
  empty: { backgroundColor: colors.card, borderRadius: 16, padding: 20, gap: 14 },
  emptyIcon: { fontSize: 40, textAlign: 'center' },
  emptyTitle: { fontSize: 20, fontWeight: '800', color: colors.text, textAlign: 'center' },
  emptyText: { fontSize: 15, color: colors.muted, textAlign: 'center', lineHeight: 21 },
  warning: { fontSize: 13, color: '#B45309', backgroundColor: '#FFFBEB', padding: 10, borderRadius: 10 },
  hint: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  error: { color: colors.danger, textAlign: 'center' },
  langRow: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
  langLabel: { fontSize: 13, fontWeight: '600', color: colors.muted, marginRight: 4 },
  langChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  langChipActive: { borderColor: colors.primary, backgroundColor: '#EEF2FF' },
  langText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  card: { backgroundColor: colors.card, borderRadius: 14, padding: 16, gap: 8 },
  position: { fontSize: 18, fontWeight: '800', color: colors.text },
  summary: { fontSize: 15, color: colors.text, lineHeight: 21 },
  progress: { fontSize: 13, fontWeight: '600', color: colors.primary, marginTop: 4 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  topic: { backgroundColor: '#EEF2FF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  topicText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  groupTitle: { fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 4 },
  question: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  questionDone: { borderColor: '#86EFAC', backgroundColor: '#F0FDF4' },
  questionHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14 },
  questionText: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text, lineHeight: 21 },
  chevron: { fontSize: 20, color: colors.muted, lineHeight: 21 },
  answer: { paddingHorizontal: 14, paddingBottom: 14, gap: 4 },
  answerLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', marginTop: 6 },
  answerText: { fontSize: 14, color: colors.text, lineHeight: 20 },
  practiceBtn: { alignSelf: 'flex-start', marginTop: 10, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: '#EEF2FF' },
  practiceText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  bullet: { fontSize: 14, color: colors.text, lineHeight: 21 },
});
