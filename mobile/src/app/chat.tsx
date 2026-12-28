// Chat screen of the assistant.
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SuggestionCard } from '@/components/SuggestionCard';
import { api } from '@/lib/api';
import { colors } from '@/lib/theme';
import type { ChatMessage, Suggestion } from '@/lib/types';

// The list can show three things: a message, a suggestion card or an error.
type Item =
  | { id: string; kind: 'message'; message: ChatMessage }
  | { id: string; kind: 'suggestion'; suggestion: Suggestion }
  | { id: string; kind: 'error'; text: string };

// Example messages. The user can tap one instead of typing.
const EXAMPLES = [
  'Which of my applications have a deadline this week?',
  'Kuzey Teknoloji invited me to an interview on 29 December at 14:00',
  'I applied to the Ege Bilişim Backend Intern position today',
  'How many applications do I have, and in which stages?',
];

// The first message. It is written here, not by the AI.
const WELCOME: ChatMessage = {
  role: 'assistant',
  content:
    "Hi! I'm your application assistant 🤖 Ask me about your applications, deadlines and interviews, " +
    "or tell me what happened and I'll suggest updates for you to approve.",
};

// The chat screen.
export default function ChatScreen() {
  // Empty space at the bottom of the phone.
  const insets = useSafeAreaInsets();
  // Everything in the chat list.
  const [items, setItems] = useState<Item[]>([{ id: 'welcome', kind: 'message', message: WELCOME }]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  // Used to scroll to the last message.
  const listRef = useRef<FlatList<Item>>(null);
  // Gives each message its own number.
  const nextId = useRef(0);
  const id = () => String(++nextId.current);

  // show suggestions the user has not answered yet (e.g. from an earlier chat)
  useEffect(() => {
    api
      .pendingSuggestions()
      .then((pending) => {
        if (pending.length) {
          setItems((prev) => [
            ...prev,
            ...pending.map((s) => ({ id: `s${s.id}`, kind: 'suggestion' as const, suggestion: s })),
          ]);
        }
      })
      .catch(() => {});
  }, []);

  // Sends the message to the backend and shows the answer.
  async function send(text: string) {
    // Do nothing if the message is empty or another one is being sent.
    const content = text.trim();
    if (!content || sending) return;
    setInput('');

    // Show the user's message at once, before the answer comes.
    const userItem: Item = { id: id(), kind: 'message', message: { role: 'user', content } };
    const next = [...items, userItem];
    setItems(next);
    setSending(true);

    // conversation for the model: only real chat messages, skip the local welcome text
    const history = next
      .filter((i): i is Extract<Item, { kind: 'message' }> => i.kind === 'message' && i.id !== 'welcome')
      .map((i) => i.message)
      .slice(-20);

    try {
      // The backend asks the AI. This can take a few seconds.
      const res = await api.chat(history);
      setItems((prev) => [
        ...prev,
        { id: id(), kind: 'message', message: { role: 'assistant', content: res.reply || '…' } },
        // If the AI suggested a change, show it as a card with Approve and Reject.
        ...res.suggestions.map((s) => ({ id: `s${s.id}`, kind: 'suggestion' as const, suggestion: s })),
      ]);
    } catch (e) {
      setItems((prev) => [
        ...prev,
        { id: id(), kind: 'error', text: e instanceof Error ? e.message : 'Something went wrong' },
      ]);
    } finally {
      setSending(false);
    }
  }

  // Show the examples only before the first message.
  const showExamples = items.filter((i) => i.kind === 'message').length === 1;

  // What the user sees.
  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}
    >
      <FlatList
        ref={listRef}
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={styles.list}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        renderItem={({ item }) => {
          if (item.kind === 'suggestion') return <SuggestionCard suggestion={item.suggestion} />;
          if (item.kind === 'error') return <Text style={styles.error}>⚠️ {item.text}</Text>;
          // The user's messages and the assistant's messages have different colours.
          const mine = item.message.role === 'user';
          return (
            <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
              <Text style={[styles.text, mine && { color: '#fff' }]}>{item.message.content}</Text>
            </View>
          );
        }}
        ListFooterComponent={
          <>
            {/* Shown while waiting for the AI. */}
            {sending && (
              <View style={[styles.bubble, styles.theirs, styles.typing]}>
                <ActivityIndicator size="small" color={colors.muted} />
                <Text style={styles.typingText}>Thinking…</Text>
              </View>
            )}
            {showExamples && (
              <View style={styles.examples}>
                <Text style={styles.examplesTitle}>Try asking</Text>
                {EXAMPLES.map((e) => (
                  <Pressable key={e} style={styles.example} onPress={() => send(e)}>
                    <Text style={styles.exampleText}>{e}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </>
        }
      />

      {/* The text box and the send button. */}
      <View style={[styles.inputBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="Ask about your applications…"
          placeholderTextColor="#A0A4B0"
          multiline
          onSubmitEditing={() => send(input)}
          blurOnSubmit={Platform.OS === 'web'}
        />
        <Pressable
          style={[styles.send, (!input.trim() || sending) && { opacity: 0.4 }]}
          onPress={() => send(input)}
          disabled={!input.trim() || sending}
        >
          <Text style={styles.sendText}>↑</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 16, gap: 10, maxWidth: 720, width: '100%', alignSelf: 'center' },
  bubble: { maxWidth: '85%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.card, borderBottomLeftRadius: 4 },
  text: { fontSize: 15, lineHeight: 21, color: colors.text },
  typing: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  typingText: { color: colors.muted, fontSize: 14 },
  error: { color: colors.danger, fontSize: 14, alignSelf: 'center', textAlign: 'center' },
  examples: { gap: 8, marginTop: 8 },
  examplesTitle: { fontSize: 13, fontWeight: '700', color: colors.muted },
  example: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 12,
  },
  exampleText: { color: colors.text, fontSize: 14 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    backgroundColor: colors.bg,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 15,
    color: colors.text,
  },
  send: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: { color: '#fff', fontSize: 20, fontWeight: '700' },
});
