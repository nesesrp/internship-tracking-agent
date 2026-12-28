// Types of the data from the backend. TypeScript shows an error if a field name is wrong.
// The five stages of an application.
export type Stage = 'saved' | 'applied' | 'interview' | 'offer' | 'rejected';

// Order of the columns on the board.
export const STAGES: Stage[] = ['saved', 'applied', 'interview', 'offer', 'rejected'];

// The logged-in user.
export interface User {
  id: number;
  email: string;
  full_name: string | null;
  created_at: string;
}

// Numbers on the profile screen.
export interface ProfileStats {
  total: number;
  by_stage: Record<Stage, number>;
  /** % of sent applications that reached interview or offer; null if none sent yet */
  interview_rate: number | null;
  upcoming_interviews: number;
}

// Everything on the profile screen.
export interface Profile {
  email: string;
  full_name: string | null;
  member_since: string;
  university: string | null;
  department: string | null;
  graduation_year: number | null;
  target_roles: string[];
  preferred_locations: string[];
  has_cv: boolean;
  cv_updated_at: string | null;
  stats: ProfileStats;
}

// Fields of the profile that can be changed.
export type ProfileUpdate = Partial<
  Pick<
    Profile,
    | 'full_name'
    | 'university'
    | 'department'
    | 'graduation_year'
    | 'target_roles'
    | 'preferred_locations'
  >
>;

// One application (one card).
export interface Application {
  id: number;
  company: string;
  position: string;
  location: string | null;
  source: string | null;
  url: string | null;
  description: string | null;
  notes: string | null;
  stage: Stage;
  applied_on: string | null;
  deadline: string | null;
  interview_at: string | null;
  created_at: string;
  updated_at: string;
}

// Data for adding or changing an application.
export type ApplicationInput = Partial<Omit<Application, 'id' | 'created_at' | 'updated_at'>> & {
  company: string;
  position: string;
};

// One line of the timeline.
export interface AppEvent {
  id: number;
  type: 'created' | 'stage_changed' | 'updated';
  message: string;
  created_at: string;
}

// The board: a list of cards for each stage.
export type Board = Record<Stage, Application[]>;

// A change suggested by the AI.
export interface Suggestion {
  id: number;
  kind: 'create' | 'update';
  status: 'pending' | 'approved' | 'rejected';
  application_id: number | null;
  company: string | null;
  payload: Record<string, unknown>;
  reason: string | null;
  summary: string;
  created_at: string;
}

// One chat message.
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

// Answer of the assistant with its suggestions.
export interface ChatResponse {
  reply: string;
  suggestions: Suggestion[];
}

// The five types of questions.
export type QuestionCategory = 'technical' | 'behavioral' | 'cv' | 'role' | 'company';

// One interview question.
export interface InterviewQuestion {
  category: QuestionCategory;
  question: string;
  why: string;
  tip: string;
}

// All questions for one application.
export interface InterviewPrep {
  id: number;
  application_id: number;
  language: 'tr' | 'en';
  based_on_posting: boolean;
  summary: string;
  focus_topics: string[];
  questions: InterviewQuestion[];
  questions_to_ask: string[];
  created_at: string;
}

// The saved CV text.
export interface Cv {
  filename: string | null;
  text: string;
  updated_at: string;
}

// One requirement of a posting.
export interface Requirement {
  skill: string;
  importance: 'required' | 'nice_to_have';
  in_cv: boolean;
  evidence: string;
  how_to_close: string;
}

// Result of the CV match.
export interface CvMatch {
  id: number;
  application_id: number;
  score: number;
  summary: string;
  requirements: Requirement[];
  strengths: string[];
  created_at: string;
}

// The CV rewritten for one posting.
export interface TailoredCv {
  id: number;
  application_id: number;
  language: 'tr' | 'en';
  name: string;
  contact: string;
  headline: string;
  summary: string;
  skills: string[];
  experience: { title: string; organization: string; period: string; bullets: string[] }[];
  projects: { name: string; bullets: string[] }[];
  education: { school: string; degree: string; period: string }[];
  other: string[];
  changes: { change: string; reason: string }[];
  warnings: string[];
  created_at: string;
}

// One reminder.
export interface Reminder {
  id: string;
  application_id: number;
  kind: 'interview' | 'deadline';
  title: string;
  body: string;
  fire_at: string;
}
