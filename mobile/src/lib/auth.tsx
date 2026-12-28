// Login state of the app: who is logged in?
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { api, ApiError, setAuthToken } from './api';
import type { User } from './types';

// The token is saved on the phone with this name.
const TOKEN_KEY = 'auth_token';

/**
 * Temporary, for development: skip the login screen and open the app as the demo user.
 * Set to false to bring back login, sign up and log out.
 */
export const SKIP_LOGIN = true;
// The demo account. All its data is made up.
const DEMO_USER = { email: 'demo@example.com', password: 'demo1234' };

// What the other screens can use.
interface AuthState {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName?: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Re-reads the user after the profile changes (name, AI language). */
  refreshUser: () => Promise<void>;
}

// Shares the login state with all screens.
const AuthContext = createContext<AuthState | null>(null);

// Wraps the whole app and keeps the user.
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Restore a saved session on app start.
  useEffect(() => {
    (async () => {
      try {
        if (SKIP_LOGIN) {
          const { access_token } = await api.login(DEMO_USER.email, DEMO_USER.password);
          setAuthToken(access_token);
          setUser(await api.me());
          return;
        }
        // Is there a saved token from the last time?
        const token = await AsyncStorage.getItem(TOKEN_KEY);
        if (token) {
          setAuthToken(token);
          setUser(await api.me());
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) await AsyncStorage.removeItem(TOKEN_KEY);
        setAuthToken(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Log in: get a token, save it on the phone and load the user.
  async function signIn(email: string, password: string) {
    const { access_token } = await api.login(email.trim(), password);
    setAuthToken(access_token);
    await AsyncStorage.setItem(TOKEN_KEY, access_token);
    setUser(await api.me());
  }

  // Sign up and then log in directly.
  async function signUp(email: string, password: string, fullName?: string) {
    await api.register(email.trim(), password, fullName?.trim());
    await signIn(email, password);
  }

  // Log out: delete the token and the reminders on the phone.
  async function signOut() {
    // don't keep reminding about the previous user's applications
    if (Platform.OS !== 'web') await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
    setAuthToken(null);
    await AsyncStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }

  // Load the user again after a change.
  async function refreshUser() {
    setUser(await api.me());
  }

  // What the user sees.
  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

// The screens call this to get the user.
export function useAuth() {
  // Gives an error if it is used in the wrong place.
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
