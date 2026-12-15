// One class's registrations and the admin's actions on them. Shared by the phone cards (admin-roster.tsx) and the
// computer table (class-table.tsx), so both screens always do exactly the same thing.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { bookingStory, groupByBooking, type AuditRow, type HistoryBooking } from '@/lib/booking-history';
import { friendlyDbError, type ClassRow } from '@/lib/classes';
import { ymdOf } from '@/lib/dates';
import { fetchMembersOverview, fullName, type MemberOverview } from '@/lib/members';
import { supabase } from '@/lib/supabase';

export type RosterRow = HistoryBooking & { profiles: { first_name: string; last_name: string | null } | null };
export type AddMode = 'charge' | 'free' | 'add';

export function useClassRoster(cls: ClassRow, onChange?: () => void) {
  const id = cls.id;
  const [all, setAll] = useState<RosterRow[] | null>(null);
  const [log, setLog] = useState<AuditRow[] | null>([]);
  const [members, setMembers] = useState<MemberOverview[]>([]);
  const [adding, setAdding] = useState(false);
  const [mode, setMode] = useState<AddMode>('charge');
  const [pick, setPick] = useState<string | null>(null);
  const [asWaitlist, setAsWaitlist] = useState(false);
  const [cancelRow, setCancelRow] = useState<RosterRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [b, o, history] = await Promise.all([
      supabase.from('bookings')
        .select('id, class_id, user_id, status, charged, attended, created_at, cancelled_at, cancelled_by, profiles!user_id(first_name, last_name)')
        .eq('class_id', id).order('created_at'),
      fetchMembersOverview(ymdOf(new Date(cls.starts_at))), // memberships and entries of the class's month
      supabase.from('admin_audit_log').select('row_id, op, actor, detail, created_at')
        .eq('table_name', 'bookings').eq('detail->>class_id', id).order('created_at', { ascending: false }).limit(1000),
    ]);
    if (b.error) setError('לא הצלחנו לטעון את רשימת המשתתפות. נסי לרענן את הדף.');
    setAll((b.data as unknown as RosterRow[]) ?? []);
    setLog(history.error ? null : ((history.data as AuditRow[]) ?? []));
    setMembers(o.members);
  }, [id, cls.starts_at]);
  // on every visit: someone may have registered or cancelled since the screen was first opened
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    setError(null);
    const { error: err } = await fn();
    if (err) setError(friendlyDbError(err.message));
    setBusy(false);
    await load();
    onChange?.();
    return !err;
  }

  const rows = (all ?? []).filter((r) => r.status !== 'cancelled');
  const stories = groupByBooking(log ?? []);
  const story = (r: RosterRow) => bookingStory(r, stories.get(r.id));
  const cancelled = (all ?? []).filter((r) => r.status === 'cancelled')
    .sort((x, y) => (y.cancelled_at ?? '').localeCompare(x.cancelled_at ?? ''))
    .map((r) => ({ row: r, story: story(r) }));

  const registered = new Set(rows.map((r) => r.user_id));
  const available = members.filter((m) => !registered.has(m.profile.id));
  const chosen = available.find((m) => m.profile.id === pick);
  const noEntries = !!chosen && chosen.entriesLeft !== null && chosen.entriesLeft <= 0;
  const going = rows.filter((r) => r.status !== 'waitlist');
  const waiting = rows.filter((r) => r.status === 'waitlist');
  const name = (r: RosterRow) => (r.profiles ? fullName(r.profiles) : '—');
  const memberOf = (r: RosterRow) => members.find((m) => m.profile.id === r.user_id);
  const outOfEntries = (r: RosterRow) => (memberOf(r)?.entriesLeft ?? 1) <= 0;

  const closeAdd = () => { setAdding(false); setPick(null); setAsWaitlist(false); };

  async function addMember() {
    if (!pick) return false;
    const ok = asWaitlist
      ? await run(() => supabase.from('bookings').insert({ class_id: id, user_id: pick, status: 'waitlist', charged: false }))
      : await run(() => supabase.rpc('admin_book', { p_class: id, p_user: pick, p_charge: mode !== 'free', p_add_entry: mode === 'add' }));
    if (ok) { setAdding(false); setPick(null); setMode('charge'); setAsWaitlist(false); }
    return ok;
  }

  async function doCancel(refund: boolean) {
    if (!cancelRow) return;
    await run(() => supabase.rpc('admin_cancel_booking', { p_booking: cancelRow.id, p_refund: refund }));
    setCancelRow(null);
  }

  const setAttended = (r: RosterRow, v: boolean) =>
    run(() => supabase.from('bookings').update({ attended: r.attended === v ? null : v }).eq('id', r.id));

  const moveIn = (r: RosterRow) => run(() => supabase.from('bookings').update({
    status: 'booked', offer_expires_at: null,
    charged: true, // every registration takes an entry (028)
  }).eq('id', r.id));

  const removeWaiting = (r: RosterRow) => run(() => supabase.rpc('admin_cancel_booking', { p_booking: r.id, p_refund: true }));

  // moving in from the waiting list: a full class asks first, and then goes over its capacity
  const [overRow, setOverRow] = useState<RosterRow | null>(null);
  const askMoveIn = (r: RosterRow) => (going.length >= cls.capacity ? setOverRow(r) : moveIn(r));
  const moveInAnyway = async () => {
    if (!overRow) return;
    await moveIn(overRow);
    setOverRow(null);
  };

  return {
    loaded: all !== null, historyFailed: log === null, error, busy,
    going, waiting, cancelled, story, name, memberOf, outOfEntries,
    adding, setAdding, mode, setMode, pick, setPick, asWaitlist, setAsWaitlist, available, chosen, noEntries, addMember, closeAdd,
    cancelRow, setCancelRow, doCancel, setAttended, removeWaiting, overRow, setOverRow, askMoveIn, moveInAnyway,
  };
}

export type ClassRoster = ReturnType<typeof useClassRoster>;
