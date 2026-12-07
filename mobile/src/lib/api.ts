import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type {
  AppEvent,
  Application,
  ApplicationInput,
  Board,
  ChatMessage,
  ChatResponse,
  InterviewPrep,
  Stage,
  Suggestion,
  User,
} from './types';

/**
 * Backend address.
 * - EXPO_PUBLIC_API_URL wins if set (e.g. a deployed server).
 * - On a phone with Expo Go, the dev server's host is the laptop's LAN IP, so we reuse it.
 * - Web and the iOS simulator can use localhost; the Android emulator uses 10.0.2.2.
 */
function resolveBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (Platform.OS !== 'web' && host) return `http://${host}:8000`;
  if (Platform.OS === 'android') return 'http://10.0.2.2:8000';
  return 'http://localhost:8000';
}

export const API_URL = resolveBaseUrl();

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let authToken: string | null = null;
export function setAuthToken(token: string | null) {
  authToken = token;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  if (init.body && typeof init.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, `Cannot reach the server at ${API_URL}`);
  }

  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = body?.detail;
    const message =
      typeof detail === 'string'
        ? detail
        : Array.isArray(detail)
          ? detail.map((d: { msg: string }) => d.msg).join('\n')
          : `Request failed (${res.status})`;
    throw new ApiError(res.status, message);
  }
  return body as T;
}

export const api = {
  register: (email: string, password: string, full_name?: string) =>
    request<User>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, full_name: full_name || null }),
    }),

  login: (email: string, password: string) =>
    request<{ access_token: string }>('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `username=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}`,
    }),

  me: () => request<User>('/auth/me'),

  board: () => request<Board>('/applications/board'),

  getApplication: (id: number) => request<Application>(`/applications/${id}`),

  createApplication: (data: ApplicationInput) =>
    request<Application>('/applications', { method: 'POST', body: JSON.stringify(data) }),

  updateApplication: (id: number, data: Partial<ApplicationInput>) =>
    request<Application>(`/applications/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  changeStage: (id: number, stage: Stage) =>
    request<Application>(`/applications/${id}/stage`, {
      method: 'PATCH',
      body: JSON.stringify({ stage }),
    }),

  deleteApplication: (id: number) => request<void>(`/applications/${id}`, { method: 'DELETE' }),

  events: (id: number) => request<AppEvent[]>(`/applications/${id}/events`),

  chat: (messages: ChatMessage[]) =>
    request<ChatResponse>('/agent/chat', { method: 'POST', body: JSON.stringify({ messages }) }),

  interviewPrep: async (appId: number): Promise<InterviewPrep | null> => {
    try {
      return await request<InterviewPrep>(`/applications/${appId}/interview-prep`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },

  generateInterviewPrep: (appId: number, language: 'tr' | 'en') =>
    request<InterviewPrep>(`/applications/${appId}/interview-prep`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),

  pendingSuggestions: () => request<Suggestion[]>('/suggestions'),

  approveSuggestion: (id: number) =>
    request<Suggestion>(`/suggestions/${id}/approve`, { method: 'POST' }),

  rejectSuggestion: (id: number) =>
    request<Suggestion>(`/suggestions/${id}/reject`, { method: 'POST' }),
};
