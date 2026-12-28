// Small helpers for dates.
// Shows a date like 29 Dec 2026.
export function formatDate(value: string | null): string {
  if (!value) return '';
  // Read the date from the text.
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Shows a date with the time.
export function formatDateTime(value: string): string {
  // backend sends naive UTC timestamps from SQLite
  const d = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Days left until a YYYY-MM-DD date (negative if past). */
export function daysUntil(value: string): number {
  // Compare the date with today and count the days.
  const target = new Date(`${value}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

// Checks that a date is written like 2026-12-31.
export const isIsoDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));
