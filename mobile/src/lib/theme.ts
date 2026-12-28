// Colours of the app. A change here changes all screens.
import type { Stage } from './types';

// Main colours.
export const colors = {
  bg: '#F5F6FA',
  card: '#FFFFFF',
  text: '#1C1E26',
  muted: '#6B7080',
  border: '#E3E5EC',
  primary: '#4F46E5',
  danger: '#DC2626',
};

// Name and colours of each stage.
export const stageInfo: Record<Stage, { label: string; color: string; bg: string }> = {
  saved: { label: 'Saved', color: '#475569', bg: '#E2E8F0' },
  applied: { label: 'Applied', color: '#1D4ED8', bg: '#DBEAFE' },
  interview: { label: 'Interview', color: '#B45309', bg: '#FEF3C7' },
  offer: { label: 'Offer', color: '#15803D', bg: '#DCFCE7' },
  rejected: { label: 'Rejected', color: '#B91C1C', bg: '#FEE2E2' },
};
