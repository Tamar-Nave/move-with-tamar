import { ageOn } from '@/lib/birth';
import { addDays, israelToDate, todayYmd } from '@/lib/dates';
import { isHealthValid } from '@/lib/health';
import { DEFAULT_LEGAL_VERSION } from '@/lib/legal';
import { fetchAdminMedals } from '@/lib/medals';
import { covers, monthOf, nextMonthOf, type Month } from '@/lib/membership-months';
import { isExcellent } from '@/lib/progress';
import { supabase } from '@/lib/supabase';

export type MemberProfile = {
  id: string; email: string; first_name: string; last_name: string | null; phone: string | null; is_admin: boolean;
  created_at: string; // her first sign-in: the day she joined
};
export type Membership = {
  id: string; user_id: string; plan: 'unlimited' | 'monthly_8'; entries_per_month: number; bonus_entries: number;
  starts_on: string; ends_on: string; status: 'active' | 'frozen' | 'ended';
};
export type Invite = {
  email: string; first_name: string; last_name: string | null;
  plan: 'unlimited' | 'monthly_8' | null; plan_entries: number | null; plan_month: string | null; // migration 032
  phone?: string | null;
  birth_date?: string | null; parent_approved_on?: string | null; // migration 033
  age: number | null; // worked out here, from birth_date
};

export type MemberOverview = {
  profile: MemberProfile;
  membership: Membership | null;
  next: Membership | null; // active or frozen membership covering the first day of next month
  entriesLeft: number | null; // null = unlimited or no plan
  bonusThisMonth: number; // entries added by hand for the current month
  paidThisMonth: boolean | null; // null = not relevant (no active membership this calendar month)
  held: boolean; // her registration is paused for this month's payment (035)
  healthApproved: boolean | null; // null = not relevant (the admin) or couldn't check
  excellent: boolean; // "מצטיינת" in the month of `at`, by classes marked as attended (same rule as her profile)
  medal: boolean; // she completed the goal of the month of `at` (038)
  terms: { on: string | null } | null; // when she approved the current terms; null = not relevant or couldn't check
  // her date of birth and the parent's approval; null = not relevant or couldn't check
  birth: { date: string | null; age: number | null; parentApprovedOn: string | null; changedAt: string | null } | null; // changedAt: she changed it herself (034)
};

export const fullName = (p: { first_name: string; last_name: string | null }) => `${p.first_name} ${p.last_name ?? ''}`.trim();

export const endOfThisMonth = () => monthOf(todayYmd()).last;
export const currentYearMonth = () => todayYmd().slice(0, 7);

/** The admin only. Only the given columns change. */
export const saveMemberPrivate = (userId: string, values: { birth_date?: string | null; parent_approved_on?: string | null; birth_changed_at?: string | null }) =>
  supabase.from('member_private').upsert({ user_id: userId, ...values }, { onConflict: 'user_id' });

/**
 * Everyone, with the membership that covers `at` and the entries used in that month. `at` is today unless the screen
 * is about another day (a class next month). `nextMonth` is always relative to today.
 */
export async function fetchMembersOverview(at: string = todayYmd()): Promise<{ members: MemberOverview[]; pending: Invite[]; nextMonth: Month }> {
  const { first, last } = monthOf(at);
  const next = addDays(last, 1);
  const nextMonth = nextMonthOf(todayYmd());
  const ym = currentYearMonth();
  const [p, m, b, inv, pay, health, bonus, came, accepted, details, legal, holds, medals] = await Promise.all([
    supabase.from('profiles').select('id, email, first_name, last_name, phone, is_admin, created_at').order('first_name'),
    supabase.from('memberships').select('*').in('status', ['active', 'frozen']).order('created_at', { ascending: false }),
    // a cancelled class gives the entry back, so it doesn't count (same rule as entries_left, migration 021)
    supabase.from('bookings').select('user_id, classes!inner(starts_at, status)').eq('charged', true).neq('classes.status', 'cancelled')
      .gte('classes.starts_at', israelToDate(first, '00:00').toISOString()).lt('classes.starts_at', israelToDate(next, '00:00').toISOString()),
    supabase.from('invites').select('*'), // the admin only; '*' also works before a new column exists
    supabase.from('membership_payments').select('user_id').eq('year_month', ym),
    supabase.from('health_declarations').select('user_id, approved_on'),
    supabase.from('membership_bonus').select('membership_id, entries').eq('month', first),
    supabase.from('bookings').select('user_id, classes!inner(starts_at, status)').eq('attended', true).eq('status', 'booked').neq('classes.status', 'cancelled')
      .gte('classes.starts_at', israelToDate(first, '00:00').toISOString()).lt('classes.starts_at', israelToDate(next, '00:00').toISOString()),
    supabase.from('terms_acceptances').select('user_id, version, accepted_at'),
    supabase.from('member_private').select('*'), // '*': the same code works before and after migration 034
    supabase.from('legal_versions').select('version').order('version', { ascending: false }).limit(1),
    supabase.from('registration_holds').select('user_id').eq('year_month', ym), // none before migration 035
    fetchAdminMedals(), // null before migration 038
  ]);
  const profiles = (p.data as MemberProfile[]) ?? [];
  const memberships = (m.data as Membership[]) ?? [];
  const paid = new Set(((pay.data as { user_id: string }[]) ?? []).map((x) => x.user_id));
  const onHold = new Set(((holds.data as { user_id: string }[] | null) ?? []).map((x) => x.user_id));
  const approvals = new Map(((health.data as { user_id: string; approved_on: string }[]) ?? []).map((x) => [x.user_id, x.approved_on]));
  const bonuses = new Map(((bonus.data as { membership_id: string; entries: number }[]) ?? []).map((x) => [x.membership_id, x.entries]));
  // the texts in force: the owner's latest version, or version 1 (the app's own) if she never edited them
  const inForce = (legal.data as { version: number }[] | null)?.[0]?.version ?? DEFAULT_LEGAL_VERSION;
  const approvedTerms = new Map(((accepted.data as { user_id: string; version: number; accepted_at: string }[] | null) ?? [])
    .filter((x) => x.version === inForce).map((x) => [x.user_id, x.accepted_at]));
  type Details = { user_id: string; birth_date: string | null; parent_approved_on: string | null; birth_changed_at?: string | null };
  const privates = new Map(((details.data as Details[] | null) ?? []).map((x) => [x.user_id, x]));
  const used: Record<string, number> = {};
  for (const row of (b.data as { user_id: string }[]) ?? []) used[row.user_id] = (used[row.user_id] ?? 0) + 1;
  const attended: Record<string, number> = {};
  for (const row of (came.data as { user_id: string }[] | null) ?? []) attended[row.user_id] = (attended[row.user_id] ?? 0) + 1;

  const medalists = new Set((medals ?? []).filter((x) => x.month === first).map((x) => x.user_id));

  const members = profiles.map((profile) => {
    const membership = memberships.find((x) => x.user_id === profile.id && covers(x, at)) ?? null;
    const upcoming = memberships.find((x) => x.user_id === profile.id && covers(x, nextMonth.first)) ?? null;
    // before migration 023 has run, the old column still holds the bonus
    const bonusThisMonth = !membership ? 0 : bonus.error ? membership.bonus_entries : bonuses.get(membership.id) ?? 0;
    const entriesLeft =
      membership?.plan === 'monthly_8' ? membership.entries_per_month + bonusThisMonth - (used[profile.id] ?? 0) : null;
    const paidThisMonth = membership && membership.status === 'active' ? paid.has(profile.id) : null;
    const healthApproved = health.error || profile.is_admin ? null : isHealthValid(approvals.get(profile.id));
    const excellent = membership?.status === 'active'
      && isExcellent({ month: attended[profile.id] ?? 0, total: 0, streakWeeks: 0 }, membership);
    const terms = accepted.error || profile.is_admin ? null : { on: approvedTerms.get(profile.id) ?? null };
    const own = privates.get(profile.id);
    const birth = details.error || profile.is_admin ? null
      : { date: own?.birth_date ?? null, age: own?.birth_date ? ageOn(own.birth_date) : null, parentApprovedOn: own?.parent_approved_on ?? null, changedAt: own?.birth_changed_at ?? null };
    const held = onHold.has(profile.id) && !paid.has(profile.id);
    return { profile, membership, next: upcoming, entriesLeft, bonusThisMonth, paidThisMonth, held, healthApproved, excellent, medal: medalists.has(profile.id), terms, birth };
  });
  const joined = new Set(profiles.map((x) => x.email.toLowerCase()));
  const pending = ((inv.data as Invite[]) ?? []).filter((i) => !joined.has(i.email.toLowerCase()))
    .map((i) => ({ ...i, age: i.birth_date ? ageOn(i.birth_date) : null }));
  return { members, pending, nextMonth };
}

export const setPaidThisMonth = (userId: string, paid: boolean) =>
  paid
    ? supabase.from('membership_payments').upsert({ user_id: userId, year_month: currentYearMonth() }, { onConflict: 'user_id,year_month' })
    : supabase.from('membership_payments').delete().eq('user_id', userId).eq('year_month', currentYearMonth());

// Israeli phone -> international digits for wa.me (e.g. "050-123-4567" -> "972501234567").
export function whatsAppDigits(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('972')) return digits;
  if (digits.startsWith('0')) return '972' + digits.slice(1);
  return digits;
}

export const paymentReminderText = (firstName: string) =>
  `היי ${firstName} מה שלומך?😊 \nרק תזכורת קטנה לגבי תשלום המנוי החודשי בסטודיו. אשמח שתסדירי אותו בהקדם🙏 \nתודה🤍`;

export function whatsAppUrl(phone: string | null | undefined, text?: string): string | null {
  const num = whatsAppDigits(phone);
  if (!num) return null;
  return text ? `https://wa.me/${num}?text=${encodeURIComponent(text)}` : `https://wa.me/${num}`;
}
