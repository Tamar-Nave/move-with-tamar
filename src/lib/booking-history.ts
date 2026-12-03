// What happened to a registration, for the admin's screens: when it was made, when a waiting spot turned into a place,
// who cancelled and from where. The bookings table keeps the times of registering and cancelling; the details in
// between come from the audit log (a database trigger records every change, kept 90 days). Without log rows the
// answer says "not known" instead of guessing. Pure functions only.
import { shortDate, timeLabel, ymdOf } from '@/lib/dates';

export type BookingStatus = 'booked' | 'waitlist' | 'offered' | 'cancelled';

export type HistoryBooking = {
  id: string; class_id: string; user_id: string; status: BookingStatus; charged: boolean; attended: boolean | null;
  created_at: string; cancelled_at: string | null; cancelled_by: string | null;
};

export type AuditRow = { row_id: string; op: string; actor: string | null; detail: { status?: BookingStatus; charged?: boolean } | null; created_at: string };

export type Story = {
  joinedAs: 'booked' | 'waitlist' | null; // null = older than the log
  addedByAdmin: boolean;
  joinedAt: string;
  offeredAt: string | null;
  gotPlace: { at: string; byAdmin: boolean } | null; // moved from the waiting list into the class
  cancel: null | {
    at: string;
    from: 'booked' | 'waitlist' | 'offered' | null;
    by: 'self' | 'admin' | 'expired';
    entry: 'returned' | 'kept' | null; // only when the admin cancelled and an entry was at stake
  };
};

export function groupByBooking(rows: AuditRow[]): Map<string, AuditRow[]> {
  const map = new Map<string, AuditRow[]>();
  for (const r of rows) {
    const list = map.get(r.row_id);
    if (list) list.push(r);
    else map.set(r.row_id, [r]);
  }
  return map;
}

export function bookingStory(b: HistoryBooking, rows: AuditRow[] = []): Story {
  const log = [...rows].sort((x, y) => Date.parse(x.created_at) - Date.parse(y.created_at));
  const insert = log.find((r) => r.op === 'INSERT');
  const first = insert?.detail?.status;
  let joinedAs: Story['joinedAs'] = first === 'booked' || first === 'waitlist' ? first : null;
  if (!joinedAs && (b.status === 'waitlist' || b.status === 'offered')) joinedAs = 'waitlist';

  let previous: BookingStatus | null = null;
  let previousCharged: boolean | null = null;
  let offeredAt: string | null = null;
  let gotPlace: Story['gotPlace'] = null;
  let cancelledFrom: BookingStatus | null = null;
  let chargedBefore: boolean | null = null;
  for (const r of log) {
    const status = r.detail?.status ?? null;
    if (status && status !== previous) {
      if (status === 'offered') offeredAt = r.created_at;
      if (status === 'booked' && previous && previous !== 'booked') gotPlace = { at: r.created_at, byAdmin: r.actor !== b.user_id };
      if (status === 'cancelled') { cancelledFrom = previous; chargedBefore = previousCharged; }
    }
    previous = status ?? previous;
    previousCharged = r.detail?.charged ?? previousCharged;
  }

  let cancel: Story['cancel'] = null;
  if (b.status === 'cancelled') {
    // only an offer that ran out is cancelled by nobody
    const by = b.cancelled_by === null ? 'expired' : b.cancelled_by === b.user_id ? 'self' : 'admin';
    const from = cancelledFrom && cancelledFrom !== 'cancelled' ? cancelledFrom : by === 'expired' ? 'offered' : null;
    const entry = by !== 'admin' ? null : b.charged ? 'kept' : chargedBefore ? 'returned' : null;
    const at = b.cancelled_at ?? log[log.length - 1]?.created_at ?? b.created_at;
    cancel = { at, from, by, entry };
  }

  return {
    joinedAs, joinedAt: b.created_at, offeredAt, gotPlace, cancel,
    addedByAdmin: !!insert?.actor && insert.actor !== b.user_id,
  };
}

/** "26/11 · 20:00" */
export const stamp = (iso: string): string => `${shortDate(ymdOf(new Date(iso)))} · ${timeLabel(iso)}`;

/** When she joined, and if relevant when the waiting spot became a place. */
export function joinLines(story: Story, status: BookingStatus): string[] {
  const joined = story.joinedAs === 'waitlist'
    ? (story.addedByAdmin ? 'הוספת להמתנה ב־' : 'הצטרפה להמתנה ב־')
    : (story.addedByAdmin ? 'רשמת אותה ב־' : 'נרשמה ב־');
  const lines = [joined + stamp(story.joinedAt)];
  if (story.gotPlace) lines.push((story.gotPlace.byAdmin ? 'העברת לאימון ב־' : 'אישרה מקום ב־') + stamp(story.gotPlace.at));
  if (status === 'offered' && story.offeredAt) lines.push('הוצע לה מקום ב־' + stamp(story.offeredAt));
  return lines;
}

export type CancelGroup = 'registration' | 'waitlist' | 'expired' | 'unknown';

export function cancelGroup(story: Story): CancelGroup {
  if (story.cancel?.by === 'expired') return 'expired';
  if (story.cancel?.from === 'booked') return 'registration';
  if (story.cancel?.from === 'waitlist' || story.cancel?.from === 'offered') return 'waitlist';
  return 'unknown';
}

const ENTRY = { returned: ' · הכניסה הוחזרה', kept: ' · בלי החזרת כניסה' } as const;

/** One line for the member's own page: what was cancelled, by whom and when. */
export function cancelLine(story: Story): string {
  const c = story.cancel!;
  if (c.by === 'expired') return `הצעה מרשימת ההמתנה פגה · ${stamp(c.at)}`;
  if (c.by === 'admin') {
    const what = c.from === 'booked' ? 'את ביטלת הרשמה' : c.from ? 'את הסרת מרשימת ההמתנה' : 'את ביטלת';
    return `${what} · ${stamp(c.at)}${c.entry ? ENTRY[c.entry] : ''}`;
  }
  const what = c.from === 'booked' ? 'ביטלה הרשמה בעצמה' : c.from === 'waitlist' ? 'ביטלה מרשימת ההמתנה בעצמה'
    : c.from === 'offered' ? 'ויתרה על מקום שהוצע לה' : 'ביטלה בעצמה';
  return `${what} · ${stamp(c.at)}`;
}

/** The same for the class screen, where the heading already says what was cancelled. */
export function cancelWho(story: Story): string {
  const c = story.cancel!;
  if (c.by === 'expired') return `לא אישרה בזמן · ${stamp(c.at)}`;
  if (c.by === 'admin') return `את ביטלת · ${stamp(c.at)}${c.entry ? ENTRY[c.entry] : ''}`;
  return `${c.from === 'offered' ? 'ויתרה על ההצעה' : 'בעצמה'} · ${stamp(c.at)}`;
}
