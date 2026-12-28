// Login and sign-up screen. Both use the same form.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

// The login screen.
export default function Login() {
  const { signIn, signUp } = useAuth();
  // Used to go to another screen.
  const router = useRouter();
  // mode decides which form is shown: login or register.
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Runs when the button is tapped: checks the fields, then logs in or signs up.
  async function submit() {
    setError(null);
    if (!email || !password) return setError('Email and password are required.');
    if (mode === 'register' && password.length < 8)
      return setError('Password must be at least 8 characters.');
    setLoading(true);
    try {
      if (mode === 'login') await signIn(email, password);
      else await signUp(email, password, fullName);
      // Success: go to the board.
      router.replace('/board');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  // What the user sees.
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <Text style={styles.logo}>🗂️</Text>
        <Text style={styles.title}>InternPath</Text>
        <Text style={styles.subtitle}>Keep every internship and job application in one place.</Text>

        <View style={styles.form}>
          {/* The name is asked only when signing up. */}
          {mode === 'register' && (
            <Field label="Full name" value={fullName} onChangeText={setFullName} placeholder="Your name" />
          )}
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder={mode === 'register' ? 'At least 8 characters' : '••••••••'}
            secureTextEntry
            onSubmitEditing={submit}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <Button title={mode === 'login' ? 'Log in' : 'Create account'} onPress={submit} loading={loading} />
        </View>

        <Pressable
          onPress={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setError(null);
          }}
        >
          <Text style={styles.switch}>
            {mode === 'login' ? "Don't have an account? Sign up" : 'Already have an account? Log in'}
          </Text>
        </Pressable>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Styles: colours, sizes and spaces of this file.
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { flex: 1, justifyContent: 'center', padding: 24, gap: 8, maxWidth: 480, width: '100%', alignSelf: 'center' },
  logo: { fontSize: 44, textAlign: 'center' },
  title: { fontSize: 26, fontWeight: '800', color: colors.text, textAlign: 'center' },
  subtitle: { fontSize: 15, color: colors.muted, textAlign: 'center', marginBottom: 16 },
  form: { gap: 14 },
  error: { color: colors.danger, fontSize: 14 },
  switch: { color: colors.primary, textAlign: 'center', marginTop: 18, fontWeight: '600' },
});
