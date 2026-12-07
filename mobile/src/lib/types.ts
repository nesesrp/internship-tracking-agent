export type Stage = 'saved' | 'applied' | 'interview' | 'offer' | 'rejected';

export const STAGES: Stage[] = ['saved', 'applied', 'interview', 'offer', 'rejected'];

export interface User {
  id: number;
  email: string;
  full_name: string | null;
  created_at: string;
}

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

export type ApplicationInput = Partial<Omit<Application, 'id' | 'created_at' | 'updated_at'>> & {
  company: string;
  position: string;
};

export interface AppEvent {
  id: number;
  type: 'created' | 'stage_changed' | 'updated';
  message: string;
  created_at: string;
}

export type Board = Record<Stage, Application[]>;
