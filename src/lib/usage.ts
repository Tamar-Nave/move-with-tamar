// The numbers of the admin's "נתוני שימוש" screen. View only, worked out from what the app already keeps.
// The clock is read here, at load, never while rendering (React Compiler).
import { bookingStory, groupByBooking, type AuditRow, type HistoryBooking } from '@/lib/booking-history';
import { addDays, dayLong, israelToDate, timeLabel, weekdayOf, ymdOf } from '@/lib/dates';
import { fetchMembersOverview, fullName, type MemberOverview } from '@/lib/members';
import { monthOf } from '@/lib/membership-months';
import { fetchRatings } from '@/lib/reviews';
import { supabase } from '@/lib/supabase';

type ClassBit = { id: string; starts_at: string; capacity: number; status: string };
type Row = HistoryBooking & { classes: { starts_at: string; status: string } };

export type Slot = { label: string; percent: number };
export type MonthStats = {
  classes: number; fill: number | null; came: number | null; slots: Slot[];
  cancels: number; late: number; noShows: number;
  byMember: { user_id: string; cancels: number; noShows: number }[];
};

const percent = (part: number, whole: number): number | null => (whole ? Math.min(100, Math.round((part / whole) * 100)) : null);

/** All rows of a query, 1000 at a time (the server's limit for one answer). */
async function every<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    const rows = (data as T[] | null) ?? [];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

const BOOKING = 'id, class_id, user_id, status, charged, attended, created_at, cancelled_at, cancelled_by, classes!inner(starts_at, status)';

/** `month`: any day of it, "YYYY-MM-DD". Classes count by their own date. */
export async function fetchMonthStats(month: string): Promise<MonthStats> {
  const { first, last } = monthOf(month);
  const from = israelToDate(first, '00:00').toISOString();
  const to = israelToDate(addDays(last, 1), '00:00').toISOString();
  const now = new Date().toISOString();
  const [classes, bookings] = await Promise.all([
    every<ClassBit>((a, b) => supabase.from('classes').select('id, starts_at, capacity, status')
      .gte('starts_at', from).lt('starts_at', to).order('starts_at').range(a, b)),
    every<Row>((a, b) => supabase.from('bookings').select(BOOKING)
      .gte('classes.starts_at', from).lt('classes.starts_at', to).order('created_at').range(a, b)),
  ]);
  const live = bookings.filter((r) => r.classes.status !== 'cancelled'); // a class the studio cancelled counts nowhere

  // ───── classes that already started ─────
  const held = classes.filter((c) => c.status !== 'cancelled' && Date.parse(c.starts_at) < Date.parse(now));
  const booked = new Map<string, number>();
  for (const r of live) if (r.status === 'booked') booked.set(r.class_id, (booked.get(r.class_id) ?? 0) + 1);
  const slots = new Map<string, { order: string; label: string; taken: number; places: number }>();
  let taken = 0;
  let places = 0;
  for (const c of held) {
    const day = ymdOf(new Date(c.starts_at));
    const time = timeLabel(c.starts_at);
    const key = `${weekdayOf(day)} ${time}`;
    const slot = slots.get(key) ?? { order: key, label: `${dayLong(day)} ${time}`, taken: 0, places: 0 };
    slot.taken += booked.get(c.id) ?? 0;
    slot.places += c.capacity;
    slots.set(key, slot);
    taken += booked.get(c.id) ?? 0;
    places += c.capacity;
  }
  const heldIds = new Set(held.map((c) => c.id));
  const marked = live.filter((r) => r.status === 'booked' && heldIds.has(r.class_id) && r.attended !== null);

  // ───── cancellations she made herself, of a place in a class (leaving the waiting list is not one) ─────
  const cancelled = live.filter((r) => r.status === 'cancelled' && r.cancelled_by === r.user_id);
  let log: AuditRow[] = [];
  for (let i = 0; i < cancelled.length; i += 100) {
    const { data } = await supabase.from('admin_audit_log').select('row_id, op, actor, detail, created_at')
      .eq('table_name', 'bookings').in('row_id', cancelled.slice(i, i + 100).map((r) => r.id));
    log = log.concat((data as AuditRow[] | null) ?? []);
  }
  const stories = groupByBooking(log);
  const gaveUp = cancelled.filter((r) => {
    const was = bookingStory(r, stories.get(r.id)).cancel?.from;
    return was !== 'waitlist' && was !== 'offered';
  });
  // "close to the class": the day before it or the day itself
  const late = gaveUp.filter((r) => r.cancelled_at && ymdOf(new Date(r.cancelled_at)) >= addDays(ymdOf(new Date(r.classes.starts_at)), -1));
  const missed = live.filter((r) => r.status === 'booked' && r.attended === false);

  const per = new Map<string, { user_id: string; cancels: number; noShows: number }>();
  const of = (id: string) => per.get(id) ?? per.set(id, { user_id: id, cancels: 0, noShows: 0 }).get(id)!;
  for (const r of gaveUp) of(r.user_id).cancels++;
  for (const r of missed) of(r.user_id).noShows++;

  return {
    classes: held.length,
    fill: percent(taken, places),
    came: percent(marked.filter((r) => r.attended).length, marked.length),
    slots: [...slots.values()].sort((a, b) => a.order.localeCompare(b.order)).map((s) => ({ label: s.label, percent: percent(s.taken, s.places) ?? 0 })),
    cancels: gaveUp.length,
    late: late.length,
    noShows: missed.length,
    byMember: [...per.values()].sort((a, b) => b.cancels + b.noShows - (a.cancels + a.noShows)),
  };
}

export type Quiet = { member: MemberOverview; last: string | null }; // last: day of her latest class
export type NowStats = {
  members: MemberOverview[]; names: Map<string, string>; invited: number; push: Set<string> | null; quiet: Quiet[];
  recipes: {
    favorites: { title: string; n: number }[];
    top: { title: string; average: number; reviews: number } | null;
    latest: { title: string; body: string; rating: number; author: string }[];
  };
};

type Extras = {
  push: string[]; favorites: { recipe_id: string; n: number }[];
  latest_reviews: { recipe_id: string; rating: number; body: string; author: string }[];
};

/** What is true today: how the app is used, who has gone quiet, and the recipes. */
export async function fetchNowStats(): Promise<NowStats> {
  const now = Date.now();
  const today = ymdOf(new Date(now));
  const since = israelToDate(addDays(today, -60), '00:00').toISOString();
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const [overview, extras, ratings, titles, recent] = await Promise.all([
    fetchMembersOverview(),
    supabase.rpc('admin_usage_extras'),
    fetchRatings(),
    supabase.from('recipes').select('id, title'),
    every<{ user_id: string; status: string; classes: { starts_at: string; status: string } }>((a, b) => supabase.from('bookings')
      .select('user_id, status, classes!inner(starts_at, status)').neq('status', 'cancelled')
      .gte('classes.starts_at', since).order('created_at').range(a, b)),
  ]);
  if (titles.error) throw titles.error;
  const members = overview.members.filter((m) => !m.profile.is_admin && m.membership);

  // she is "in" with a place in a class of the last week, or any registration or waiting spot for one still ahead
  const around = new Set<string>();
  const last = new Map<string, number>();
  for (const r of recent) {
    if (r.classes.status === 'cancelled') continue;
    const start = Date.parse(r.classes.starts_at);
    if (start >= now || (start >= weekAgo && r.status === 'booked')) around.add(r.user_id);
    if (r.status === 'booked' && start < now && start > (last.get(r.user_id) ?? 0)) last.set(r.user_id, start);
  }
  const quiet = members.filter((m) => m.membership!.status === 'active' && !around.has(m.profile.id))
    .map((m) => ({ member: m, last: last.has(m.profile.id) ? ymdOf(new Date(last.get(m.profile.id)!)) : null }))
    .sort((a, b) => (a.last ?? '').localeCompare(b.last ?? ''));

  const data = extras.error ? null : (extras.data as Extras | null);
  const title = new Map(((titles.data as { id: string; title: string }[] | null) ?? []).map((r) => [r.id, r.title]));
  const top = Object.entries(ratings ?? {}).filter(([id]) => title.has(id))
    .sort(([, a], [, b]) => b.average - a.average || b.reviews - a.reviews)[0];
  return {
    members,
    names: new Map(overview.members.map((m) => [m.profile.id, fullName(m.profile)])),
    invited: overview.pending.length,
    push: data ? new Set(data.push) : null,
    quiet,
    recipes: {
      favorites: (data?.favorites ?? []).filter((f) => title.has(f.recipe_id)).slice(0, 5).map((f) => ({ title: title.get(f.recipe_id)!, n: f.n })),
      top: top ? { title: title.get(top[0])!, ...top[1] } : null,
      latest: (data?.latest_reviews ?? []).map((r) => ({ title: title.get(r.recipe_id) ?? '', body: r.body, rating: r.rating, author: r.author })),
    },
  };
}
