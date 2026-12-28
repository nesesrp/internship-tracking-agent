import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { api, ApiError, setAuthToken } from './api';
import type { User } from './types';

const TOKEN_KEY = 'auth_token';

/**
 * Temporary, for development: skip the login screen and open the app as the demo user.
 * Set to false to bring back login, sign up and log out.
 */
export const SKIP_LOGIN = true;
const DEMO_USER = { email: 'demo@example.com', password: 'demo1234' };

interface AuthState {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName?: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Re-reads the user after the profile changes (name, AI language). */
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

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

  async function signIn(email: string, password: string) {
    const { access_token } = await api.login(email.trim(), password);
    setAuthToken(access_token);
    await AsyncStorage.setItem(TOKEN_KEY, access_token);
    setUser(await api.me());
  }

  async function signUp(email: string, password: string, fullName?: string) {
    await api.register(email.trim(), password, fullName?.trim());
    await signIn(email, password);
  }

  async function signOut() {
    // don't keep reminding about the previous user's applications
    if (Platform.OS !== 'web') await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
    setAuthToken(null);
    await AsyncStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }

  async function refreshUser() {
    setUser(await api.me());
  }

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
