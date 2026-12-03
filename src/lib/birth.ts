// Dates of birth: typed as DD/MM/YYYY, kept as YYYY-MM-DD. Only the admin enters and sees them.
import { fullDate, todayYmd } from '@/lib/dates';

export const ADULT_AGE = 18;

/**
 * Keeps the digits and puts the slashes in by itself, so a number keyboard is enough ("12052010").
 * A "/", "." or "-" typed after the day or the month is accepted too.
 */
export function formatBirthInput(raw: string): string {
  const text = raw.replace(/(^|[./\-\s])(\d)(?=[./\-\s])/g, '$10$2'); // "1/5/2010" -> "01/05/2010"
  const d = text.replace(/\D/g, '').slice(0, 8);
  const shown = [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/');
  return /[./\-\s]$/.test(text) && (d.length === 2 || d.length === 4) ? shown + '/' : shown;
}

/** The typed date as YYYY-MM-DD; '' when the field is empty; null while it isn't a real past date. */
export function parseBirthInput(text: string): string | null {
  if (!text.trim()) return '';
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!m) return null;
  const ymd = `${m[3]}-${m[2]}-${m[1]}`;
  const date = new Date(`${ymd}T12:00:00Z`);
  const real = !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === ymd;
  return real && ymd > '1920-01-01' && ymd <= todayYmd() ? ymd : null;
}

export const birthInputOf = (ymd: string | null | undefined) => (ymd ? fullDate(ymd) : '');

/** Full years on `today`. Call it when loading or typing, not while drawing the screen. */
export function ageOn(birth: string, today: string = todayYmd()): number {
  const years = Number(today.slice(0, 4)) - Number(birth.slice(0, 4));
  return today.slice(5) < birth.slice(5) ? years - 1 : years;
}

export const needsParent = (age: number | null | undefined) => age !== null && age !== undefined && age < ADULT_AGE;
