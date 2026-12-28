import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type {
  AppEvent,
  Application,
  ApplicationInput,
  Board,
  ChatMessage,
  ChatResponse,
  Cv,
  CvMatch,
  TailoredCv,
  InterviewPrep,
  Profile,
  ProfileUpdate,
  Reminder,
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

/** Turns a 404 into null (for "not created yet" resources). */
async function orNull<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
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

  changePassword: (current_password: string, new_password: string) =>
    request<void>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    }),

  changeEmail: (new_email: string, password: string) =>
    request<User>('/auth/change-email', { method: 'POST', body: JSON.stringify({ new_email, password }) }),

  deleteAccount: (password: string) =>
    request<void>('/auth/me', { method: 'DELETE', body: JSON.stringify({ password }) }),

  /** pastDays > 0 also returns reminders that already went out (for the notifications screen). */
  reminders: (tz: string, opts: { interviews: boolean; deadlines: boolean }, pastDays = 0) =>
    request<Reminder[]>(
      `/reminders?tz=${encodeURIComponent(tz)}&interviews=${opts.interviews}&deadlines=${opts.deadlines}&past_days=${pastDays}`,
    ),

  // ----- profile -----
  profile: () => request<Profile>('/profile'),

  updateProfile: (data: ProfileUpdate) =>
    request<Profile>('/profile', { method: 'PATCH', body: JSON.stringify(data) }),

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

  interviewPrep: (appId: number) => orNull(request<InterviewPrep>(`/applications/${appId}/interview-prep`)),

  generateInterviewPrep: (appId: number, language: 'tr' | 'en') =>
    request<InterviewPrep>(`/applications/${appId}/interview-prep`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),

  // ----- CV -----
  getCv: () => orNull(request<Cv>('/profile/cv')),

  saveCvText: (text: string) =>
    request<Cv>('/profile/cv', { method: 'PUT', body: JSON.stringify({ text }) }),

  /** `file` is a web File, or {uri, name, type} on iOS / Android. */
  uploadCv: (file: File | { uri: string; name: string; type: string }) => {
    const form = new FormData();
    form.append('file', file as unknown as Blob);
    return request<Cv>('/profile/cv/upload', { method: 'POST', body: form });
  },

  deleteCv: () => request<void>('/profile/cv', { method: 'DELETE' }),

  cvMatch: (appId: number) => orNull(request<CvMatch>(`/applications/${appId}/cv-match`)),

  createCvMatch: (appId: number, language: 'tr' | 'en') =>
    request<CvMatch>(`/applications/${appId}/cv-match`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),

  tailoredCv: (appId: number) => orNull(request<TailoredCv>(`/applications/${appId}/tailored-cv`)),

  createTailoredCv: (appId: number, language: 'tr' | 'en') =>
    request<TailoredCv>(`/applications/${appId}/tailored-cv`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),

  pendingSuggestions: () => request<Suggestion[]>('/suggestions'),

  approveSuggestion: (id: number) =>
    request<Suggestion>(`/suggestions/${id}/approve`, { method: 'POST' }),

  rejectSuggestion: (id: number) =>
    request<Suggestion>(`/suggestions/${id}/reject`, { method: 'POST' }),
};
