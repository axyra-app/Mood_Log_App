import { journalDayKey } from './journalFilters.ts';

export const JOURNAL_PAGE_SIZE = 25;

// Boundaries are local calendar dates, not 24-hour durations (DST can vary).
export function journalDayBounds(day: string): { start: Date; end: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [year, month, date] = day.split('-').map(Number);
  if (year < 100) return null;
  const start = new Date(year, month - 1, date);
  if (journalDayKey(start) !== day) return null;
  return { start, end: new Date(year, month - 1, date + 1) };
}
