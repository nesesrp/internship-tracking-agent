// All requests to the backend are in this file.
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
  // An address given in the settings comes first.
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  // Address of the computer that runs the app during development.
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (Platform.OS !== 'web' && host) return `http://${host}:8000`;
  if (Platform.OS === 'android') return 'http://10.0.2.2:8000';
  return 'http://localhost:8000';
}

// The address used for all requests.
export const API_URL = resolveBaseUrl();

// Error with the status code, for example 401 or 404.
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// The login token. It is added to every request.
let authToken: string | null = null;
// Called after login and logout.
export function setAuthToken(token: string | null) {
  authToken = token;
}

// Every request goes through this function.
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  // Extra information sent with the request.
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  // Tell the backend who the user is.
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  if (init.body && typeof init.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  let res: Response;
  try {
    // Send the request.
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    // No answer at all: the server is closed or there is no connection.
    throw new ApiError(0, `Cannot reach the server at ${API_URL}`);
  }

  if (res.status === 204) return undefined as T;
  // The answer of the backend.
  const body = await res.json().catch(() => null);
  // The backend returned an error: take its message and show it.
  if (!res.ok) {
    // The error text from the backend.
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

// One short function for each endpoint. The screens use these.
export const api = {
  // Sign up.
  register: (email: string, password: string, full_name?: string) =>
    request<User>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, full_name: full_name || null }),
    }),

  // The login sends a form, because the OAuth2 standard wants it.
  login: (email: string, password: string) =>
    request<{ access_token: string }>('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `username=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}`,
    }),

  // Information about the logged-in user.
  me: () => request<User>('/auth/me'),

  // Change the password.
  changePassword: (current_password: string, new_password: string) =>
    request<void>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    }),

  // Change the email.
  changeEmail: (new_email: string, password: string) =>
    request<User>('/auth/change-email', { method: 'POST', body: JSON.stringify({ new_email, password }) }),

  // Delete the account.
  deleteAccount: (password: string) =>
    request<void>('/auth/me', { method: 'DELETE', body: JSON.stringify({ password }) }),

  /** pastDays > 0 also returns reminders that already went out (for the notifications screen). */
  reminders: (tz: string, opts: { interviews: boolean; deadlines: boolean }, pastDays = 0) =>
    request<Reminder[]>(
      `/reminders?tz=${encodeURIComponent(tz)}&interviews=${opts.interviews}&deadlines=${opts.deadlines}&past_days=${pastDays}`,
    ),

  // ----- profile -----
  // Get the profile and the statistics.
  profile: () => request<Profile>('/profile'),

  // Change the profile.
  updateProfile: (data: ProfileUpdate) =>
    request<Profile>('/profile', { method: 'PATCH', body: JSON.stringify(data) }),

  // ----- applications -----
  // All cards, grouped by stage.
  board: () => request<Board>('/applications/board'),

  // One application.
  getApplication: (id: number) => request<Application>(`/applications/${id}`),

  // Add an application.
  createApplication: (data: ApplicationInput) =>
    request<Application>('/applications', { method: 'POST', body: JSON.stringify(data) }),

  // Change an application.
  updateApplication: (id: number, data: Partial<ApplicationInput>) =>
    request<Application>(`/applications/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  // Move a card to another stage.
  changeStage: (id: number, stage: Stage) =>
    request<Application>(`/applications/${id}/stage`, {
      method: 'PATCH',
      body: JSON.stringify({ stage }),
    }),

  // Delete an application.
  deleteApplication: (id: number) => request<void>(`/applications/${id}`, { method: 'DELETE' }),

  // The timeline of an application.
  events: (id: number) => request<AppEvent[]>(`/applications/${id}/events`),

  // ----- assistant and interview prep -----
  // Send a message to the assistant.
  chat: (messages: ChatMessage[]) =>
    request<ChatResponse>('/agent/chat', { method: 'POST', body: JSON.stringify({ messages }) }),

  // Get the saved questions, or null.
  interviewPrep: (appId: number) => orNull(request<InterviewPrep>(`/applications/${appId}/interview-prep`)),

  // Ask the AI for new questions.
  generateInterviewPrep: (appId: number, language: 'tr' | 'en') =>
    request<InterviewPrep>(`/applications/${appId}/interview-prep`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),

  // ----- CV -----
  // Get the saved CV, or null.
  getCv: () => orNull(request<Cv>('/profile/cv')),

  // Save a pasted CV.
  saveCvText: (text: string) =>
    request<Cv>('/profile/cv', { method: 'PUT', body: JSON.stringify({ text }) }),

  /** `file` is a web File, or {uri, name, type} on iOS / Android. */
  uploadCv: (file: File | { uri: string; name: string; type: string }) => {
    // Files are sent as form data.
    const form = new FormData();
    form.append('file', file as unknown as Blob);
    return request<Cv>('/profile/cv/upload', { method: 'POST', body: form });
  },

  // Delete the CV.
  deleteCv: () => request<void>('/profile/cv', { method: 'DELETE' }),

  // Get the saved match, or null.
  cvMatch: (appId: number) => orNull(request<CvMatch>(`/applications/${appId}/cv-match`)),

  // Ask for a new match.
  createCvMatch: (appId: number, language: 'tr' | 'en') =>
    request<CvMatch>(`/applications/${appId}/cv-match`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),

  // Get the saved tailored CV, or null.
  tailoredCv: (appId: number) => orNull(request<TailoredCv>(`/applications/${appId}/tailored-cv`)),

  // Ask for a new tailored CV.
  createTailoredCv: (appId: number, language: 'tr' | 'en') =>
    request<TailoredCv>(`/applications/${appId}/tailored-cv`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),

  // ----- suggestions: approve and reject -----
  // Suggestions that wait for an answer.
  pendingSuggestions: () => request<Suggestion[]>('/suggestions'),

  // The user tapped Approve.
  approveSuggestion: (id: number) =>
    request<Suggestion>(`/suggestions/${id}/approve`, { method: 'POST' }),

  // The user tapped Reject.
  rejectSuggestion: (id: number) =>
    request<Suggestion>(`/suggestions/${id}/reject`, { method: 'POST' }),
};
