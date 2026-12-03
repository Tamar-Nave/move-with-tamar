// Memberships are by calendar month. Around the end of a month a member holds two: this month's and the next one.
// The database picks the membership by the class's date (migrations 001/023); this file is what the screens need.
// Pure functions only. Pass the day in from a load or an event, never read the clock while rendering (React Compiler).
import { addDays, fullDate } from '@/lib/dates';

export type Period = { starts_on: string; ends_on: string };
export type Month = { first: string; last: string; name: string };

export const monthName = (ymd: string): string =>
  new Intl.DateTimeFormat('he-IL', { month: 'long', timeZone: 'UTC' }).format(new Date(`${ymd.slice(0, 7)}-15T12:00:00Z`));

export function monthOf(ymd: string): Month {
  const first = `${ymd.slice(0, 7)}-01`;
  const after = `${addDays(first, 32).slice(0, 7)}-01`;
  return { first, last: addDays(after, -1), name: monthName(first) };
}

export const nextMonthOf = (ymd: string): Month => monthOf(addDays(monthOf(ymd).last, 1));

export const covers = (m: Period, ymd: string): boolean => m.starts_on <= ymd && m.ends_on >= ymd;

/** "מנוי דצמבר" (or "מנוי נובמבר–דצמבר" for one that spans months). */
export const membershipTitle = (m: Period): string =>
  m.starts_on.slice(0, 7) === m.ends_on.slice(0, 7)
    ? `מנוי ${monthName(m.ends_on)}`
    : `מנוי ${monthName(m.starts_on)}–${monthName(m.ends_on)}`;

export const periodLabel = (m: Period): string => `${fullDate(m.starts_on)} – ${fullDate(m.ends_on)}`;

/** The membership running today and the one that has not started yet, when a member holds both. Otherwise null. */
export function currentAndUpcoming<T extends Period>(memberships: T[], today: string): [T, T] | null {
  const current = memberships.find((m) => covers(m, today));
  const upcoming = memberships.filter((m) => m.starts_on > today).sort((a, b) => a.starts_on.localeCompare(b.starts_on))[0];
  return current && upcoming ? [current, upcoming] : null;
}

type Held = Period & { id: string; status: string };

/**
 * Who "renew for everyone" is about: renewed = has a membership that starts for next month, eligible = active now and
 * nothing for next month, frozen = frozen now (skipped), none = no membership at all (admins are not listed there).
 * `next` is whatever active or frozen membership covers the first day of next month.
 */
export function renewalGroups<T extends { membership: Held | null; next: Held | null; profile: { is_admin: boolean } }>(rows: T[]) {
  const eligible: T[] = [];
  const frozen: T[] = [];
  const none: T[] = [];
  const renewed: T[] = [];
  for (const row of rows) {
    if (row.next) {
      if (row.next.id !== row.membership?.id) renewed.push(row);
    } else if (row.membership?.status === 'active') eligible.push(row);
    else if (row.membership) frozen.push(row);
    else if (!row.profile.is_admin) none.push(row);
  }
  return { eligible, frozen, none, renewed };
}
