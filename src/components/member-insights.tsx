// Everything about one member, for the admin (view only): a summary of this month and the next, and collapsible
// lists of upcoming and past registrations, cancellations, payments and memberships. Tapping a class opens it.
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Badge, Btn, C, Card, Disclosure, ErrorText, Loading, Muted } from '@/components/ui';
import { bookingStory, cancelLine, groupByBooking, joinLines, stamp, type AuditRow, type HistoryBooking } from '@/lib/booking-history';
import { CLASS_SELECT, classLabel, type ClassRow } from '@/lib/classes';
import { dayShort, fullDate, shortDate, timeLabel, todayYmd, ymdOf } from '@/lib/dates';
import { fetchAdminMedals, medalCount, medalMonth, type Medal } from '@/lib/medals';
import { type MemberOverview, type Membership } from '@/lib/members';
import { planLabel } from '@/lib/plans';
import { covers, monthName, monthOf, type Month } from '@/lib/membership-months';
import { UNLIMITED_EXCELLENT, computeProgress, neededForExcellent } from '@/lib/progress';
import { supabase } from '@/lib/supabase';

type Row = HistoryBooking & { classes: ClassRow };
type Payment = { year_month: string; paid_at: string };
type Data = {
  now: string; today: string; bookings: Row[]; log: AuditRow[] | null; payments: Payment[]; memberships: Membership[];
  nextBonus: number; queue: Record<string, string[]>; // class id -> ids of the waiting bookings, first in line first
  medals: Omit<Medal, 'seen'>[] | null; // null before migration 038
};

const MONTHS_STEP = 3;
const monthsBack = (today: string, n: number): string => {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 10);
};
const classDay = (r: Row) => ymdOf(new Date(r.classes.starts_at));
const classTitle = (r: Row) => `${dayShort(classDay(r))} ${shortDate(classDay(r))} · ${timeLabel(r.classes.starts_at)} · ${classLabel(r.classes)}`;

/** `beside` (wide screen only): cards that sit in a second column next to the lists. The summary stays across both. */
export function MemberInsights({ member, nextMonth, beside }: { member: MemberOverview; nextMonth: Month; beside?: ReactNode }) {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [months, setMonths] = useState(MONTHS_STEP);
  const id = member.profile.id;

  const load = useCallback(async () => {
    const now = new Date().toISOString();
    const [b, log, pay, mem, medals] = await Promise.all([
      supabase.from('bookings')
        .select(`id, class_id, user_id, status, charged, attended, created_at, cancelled_at, cancelled_by, classes!inner(${CLASS_SELECT})`)
        .eq('user_id', id).order('created_at', { ascending: false }).limit(1000),
      supabase.from('admin_audit_log').select('row_id, op, actor, detail, created_at')
        .eq('table_name', 'bookings').eq('detail->>user_id', id).order('created_at', { ascending: false }).limit(1000),
      supabase.from('membership_payments').select('year_month, paid_at').eq('user_id', id),
      supabase.from('memberships').select('*').eq('user_id', id).order('starts_on', { ascending: false }),
      fetchAdminMedals(id),
    ]);
    if (b.error || pay.error || mem.error) { setFailed(true); return; }
    const bookings = (b.data as unknown as Row[]) ?? [];
    const waitingFor = bookings.filter((x) => x.status === 'waitlist' && x.classes.starts_at >= now).map((x) => x.class_id);
    const [others, bonus] = await Promise.all([
      waitingFor.length
        ? supabase.from('bookings').select('id, class_id').in('class_id', waitingFor).eq('status', 'waitlist').order('created_at')
        : Promise.resolve({ data: [] }),
      member.next
        ? supabase.from('membership_bonus').select('entries').eq('membership_id', member.next.id).eq('month', nextMonth.first)
        : Promise.resolve({ data: [] }),
    ]);
    const queue: Record<string, string[]> = {};
    for (const x of (others.data as { id: string; class_id: string }[] | null) ?? []) (queue[x.class_id] ??= []).push(x.id);
    setData({
      now, today: todayYmd(), bookings, queue, medals,
      log: log.error ? null : ((log.data as AuditRow[]) ?? []),
      payments: (pay.data as Payment[]) ?? [],
      memberships: (mem.data as Membership[]) ?? [],
      nextBonus: ((bonus.data as { entries: number }[] | null) ?? [])[0]?.entries ?? 0,
    });
    setFailed(false);
  }, [id, member, nextMonth.first]);
  // runs on every visit, and again after anything on the page changes the member
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // the same shape while loading and after, so the cards beside are never rebuilt
  const columns = (top: ReactNode, rest: ReactNode) => (
    <>
      {top}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 14 }}>
        <View style={column}>{rest}</View>
        <View style={column}>{beside}</View>
      </View>
    </>
  );
  if (failed) {
    const error = <ErrorText>לא הצלחנו לטעון את הנתונים של {member.profile.first_name}. רענני את המסך.</ErrorText>;
    return beside ? columns(error, null) : error;
  }
  if (!data) return beside ? columns(<Loading />, null) : <Loading />;

  const { now, today, bookings, memberships } = data;
  const stories = groupByBooking(data.log ?? []);
  const story = (r: Row) => bookingStory(r, stories.get(r.id));
  const since = monthsBack(today, months);
  const hasOlder = (list: Row[]) => list.some((r) => classDay(r) < since);

  const live = bookings.filter((r) => r.status !== 'cancelled');
  const upcoming = live.filter((r) => r.classes.starts_at >= now && r.classes.status !== 'cancelled')
    .sort((x, y) => x.classes.starts_at.localeCompare(y.classes.starts_at));
  const pastAll = live.filter((r) => r.classes.starts_at < now).sort((x, y) => y.classes.starts_at.localeCompare(x.classes.starts_at));
  const past = pastAll.filter((r) => classDay(r) >= since);
  const held = past.filter((r) => r.status === 'booked' && r.classes.status !== 'cancelled');
  const cancelledAll = bookings.filter((r) => r.status === 'cancelled')
    .sort((x, y) => (y.cancelled_at ?? '').localeCompare(x.cancelled_at ?? ''));
  const cancelled = cancelledAll.filter((r) => ymdOf(new Date(r.cancelled_at ?? r.created_at)) >= since);

  // ───── summary ─────
  const thisMonth = monthOf(today);
  const inMonth = (r: Row, m: Month) => classDay(r) >= m.first && classDay(r) <= m.last && r.classes.status !== 'cancelled';
  const plan = member.membership;
  const used = bookings.filter((r) => inMonth(r, thisMonth) && (plan?.plan === 'unlimited' ? r.status === 'booked' : r.charged)).length;
  const progress = computeProgress(bookings.filter((r) => r.attended === true && r.status === 'booked' && r.classes.status !== 'cancelled').map((r) => r.classes.starts_at), today);
  const next = member.next && member.next.id !== plan?.id ? member.next : null;
  const nextBooked = bookings.filter((r) => inMonth(r, nextMonth) && r.status === 'booked').length;
  const nextLeft = next?.plan === 'monthly_8'
    ? next.entries_per_month + data.nextBonus - bookings.filter((r) => inMonth(r, nextMonth) && r.charged).length : null;
  const tiles: { value: number; label: string; bg: string; fg: string }[] = [
    { value: used, label: plan?.plan === 'unlimited' ? 'אימונים החודש' : 'כניסות נוצלו', bg: C.primarySoft, fg: '#5C4A42' },
    ...(member.entriesLeft !== null ? [{ value: member.entriesLeft, label: 'נשארו החודש', bg: '#E6EEDF', fg: C.success }] : []),
    { value: progress.month, label: 'הגעות החודש', bg: '#fff', fg: '#5C4A42' },
  ];

  // ───── lists ─────
  const rangeText = `${months} חודשים אחרונים`;
  const upcomingWaiting = upcoming.filter((r) => r.status !== 'booked').length;
  const more = (list: Row[]) => hasOlder(list) && <Btn label="הצגת עוד" variant="secondary" onPress={() => setMonths(months + MONTHS_STEP)} />;
  const logMissing = data.log === null && <Muted>לא הצלחנו לטעון את פירוט הפעולות, ולכן חלק מהפרטים חסרים.</Muted>;

  const payments = new Map(data.payments.map((p) => [p.year_month, p.paid_at]));
  const paymentMonths = new Set(data.payments.map((p) => p.year_month));
  for (const m of memberships) {
    // every month a membership ran, up to this one
    if (m.starts_on > today || (m.status === 'ended' && m.ends_on < m.starts_on)) continue;
    for (let d = monthOf(m.starts_on); d.first <= m.ends_on && d.first <= thisMonth.first; d = monthOf(addMonth(d.first))) paymentMonths.add(d.first.slice(0, 7));
  }
  const monthList = [...paymentMonths].sort().reverse();
  const currentPaid = payments.has(today.slice(0, 7));

  const membershipState = (m: Membership): { label: string; tone: 'brand' | 'green' | 'orange' | 'gray' } => {
    if (m.status === 'ended') return { label: m.starts_on > today ? 'בוטל' : 'הסתיים', tone: 'gray' };
    if (m.status === 'frozen') return { label: 'מוקפא', tone: 'orange' };
    if (m.starts_on > today) return { label: 'הבא', tone: 'brand' };
    return covers(m, today) ? { label: 'פעיל', tone: 'green' } : { label: 'הסתיים', tone: 'gray' };
  };

  const summary = (
      <Card style={{ gap: 12 }}>
        <Text style={title}>סיכום · {thisMonth.name}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {tiles.map((t) => (
            <View key={t.label} style={{ flexGrow: 1, flexBasis: '28%', backgroundColor: t.bg, borderRadius: 18, padding: 10, alignItems: 'center' }}>
              <Text style={{ fontSize: 28, fontWeight: '600', color: t.fg }}>{t.value}</Text>
              <Text style={{ fontSize: 12, color: t.fg === C.success ? C.success : C.textMuted }}>{t.label}</Text>
            </View>
          ))}
        </View>
        {!plan && <Muted>אין מנוי פעיל החודש.</Muted>}
        {member.excellent && plan && (
          <View style={{ backgroundColor: '#FBEFC9', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 }}>
            <Text style={{ fontSize: 14, lineHeight: 21, color: '#5A3A06', textAlign: 'right' }}>
              <Text style={{ fontWeight: '700' }}>מצטיינת ב{thisMonth.name}: </Text>
              {plan.plan === 'unlimited'
                ? `הגיעה ל־${progress.month} אימונים (צריך ${UNLIMITED_EXCELLENT}).`
                : `הגיעה ל־${progress.month} אימונים מתוך ${plan.entries_per_month} (צריך ${neededForExcellent(plan)}).`}
            </Text>
          </View>
        )}
        {!(member.next && !next) && (
          <Text style={line}>
            {nextMonth.name}: {next
              ? `${nextBooked === 0 ? 'אין עדיין הרשמות' : nextBooked === 1 ? 'רשומה לאימון אחד' : `רשומה ל־${nextBooked} אימונים`} · ${
                nextLeft === null ? 'ללא הגבלה' : nextLeft === 1 ? 'נשארה כניסה אחת' : `נשארו ${nextLeft} כניסות`}${next.status === 'frozen' ? ' · מוקפא' : ''}`
              : 'אין עדיין מנוי'}
          </Text>
        )}
      </Card>
  );
  const lists = (
    <>
      <Disclosure title="הרשמות עתידיות"
        summary={upcoming.length
          ? `${upcoming.length === 1 ? 'אימון אחד' : `${upcoming.length} אימונים`}${upcomingWaiting ? ` · ${upcomingWaiting === 1 ? 'אחד' : upcomingWaiting} ברשימת המתנה` : ''}`
          : 'אין הרשמות עתידיות'}>
        {logMissing}
        {upcoming.length === 0 && <Muted>אין הרשמות עתידיות.</Muted>}
        {upcoming.map((r) => {
          const place = (data.queue[r.class_id] ?? []).indexOf(r.id) + 1;
          return (
            <Item key={r.id} title={classTitle(r)} lines={joinLines(story(r), r.status)} onPress={() => router.push(`/schedule/${r.class_id}` as never)}
              badge={r.status === 'booked' ? <Badge label="רשומה" tone="brand" />
                : <Badge label={r.status === 'offered' ? 'הוצע לה מקום' : `המתנה${place ? ` · ${place}` : ''}`} tone="orange" />} />
          );
        })}
      </Disclosure>

      <Disclosure title="הרשמות עבר" summary={`${rangeText} · הגיעה ל־${held.filter((r) => r.attended === true).length} מתוך ${held.length}`}>
        {logMissing}
        {past.length === 0 && <Muted>אין הרשמות ב־{rangeText}.</Muted>}
        {past.map((r) => (
          <Item key={r.id} title={classTitle(r)} lines={joinLines(story(r), r.status)} onPress={() => router.push(`/schedule/${r.class_id}` as never)}
            badge={r.classes.status === 'cancelled' ? <Badge label="האימון בוטל" tone="gray" />
              : r.status !== 'booked' ? <Badge label="נשארה בהמתנה" tone="gray" />
              : r.attended === true ? <Badge label="✓ הגיעה" tone="green" />
              : r.attended === false ? <Badge label="✗ לא הגיעה" tone="red" />
              : <Badge label="לא סומנה" tone="gray" />} />
        ))}
        {more(pastAll)}
      </Disclosure>

      <Disclosure title="ביטולים" summary={cancelled.length ? `${cancelled.length === 1 ? 'ביטול אחד' : cancelled.length} ב־${rangeText}` : `אין ביטולים ב־${rangeText}`}>
        {logMissing}
        {cancelled.length === 0 && <Muted>אין ביטולים ב־{rangeText}.</Muted>}
        {cancelled.map((r) => {
          const s = story(r);
          const joined = s.joinedAs === 'waitlist' ? 'הצטרפה ב־' : 'נרשמה ב־';
          return (
            <Item key={r.id} title={classTitle(r)} lines={[cancelLine(s), joined + stamp(s.joinedAt)]}
              onPress={() => router.push(`/schedule/${r.class_id}` as never)} />
          );
        })}
        {more(cancelledAll)}
      </Disclosure>

      <Disclosure title="תשלומים" summary={monthList.length ? `${thisMonth.name} ${currentPaid ? 'שולם' : 'לא סומן'}` : 'אין עדיין תשלומים'}>
        {monthList.map((ym) => {
          const paidAt = payments.get(ym);
          return (
            <Item key={ym} title={`${monthName(`${ym}-01`)} ${ym.slice(0, 4)}`}
              lines={paidAt ? [`סומן ב־${fullDate(ymdOf(new Date(paidAt)))}`] : []}
              badge={paidAt ? <Badge label="✓ שולם" tone="green" /> : <Badge label="לא סומן" tone="red" />} />
          );
        })}
      </Disclosure>

      {data.medals && (
        <Disclosure title="מדליות"
          summary={data.medals.length === 0 ? 'אין עדיין מדליות' : data.medals.length === 1 ? 'מדליה אחת' : `${data.medals.length} מדליות`}>
          {data.medals.length === 0 && <Muted>מדליה מתקבלת בחודש שבו השלימה את היעד. נספר מדצמבר 2026.</Muted>}
          {data.medals.map((m) => <Item key={m.month} title={medalMonth(m.month)} lines={[medalCount({ ...m, seen: true })]} />)}
        </Disclosure>
      )}

      <Disclosure title="היסטוריית מנויים"
        summary={memberships.length ? `מאז ${monthName(memberships[memberships.length - 1].starts_on)} ${memberships[memberships.length - 1].starts_on.slice(0, 4)}` : 'אין מנויים'}>
        {memberships.map((m) => {
          const state = membershipState(m);
          return (
            <Item key={m.id} title={planLabel(m)} lines={[`${fullDate(m.starts_on)} – ${fullDate(m.ends_on)}`]}
              badge={<Badge label={state.label} tone={state.tone} />} />
          );
        })}
      </Disclosure>
    </>
  );
  return beside ? columns(summary, lists) : <>{summary}{lists}</>;
}

const column = { flexGrow: 1, flexShrink: 1, flexBasis: 300, minWidth: 0, gap: 14 } as const;

const addMonth = (first: string): string => {
  const d = new Date(`${first}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
};

const title = { fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' } as const;
const line = { fontSize: 14, color: C.text, textAlign: 'right' } as const;

/** One row inside a collapsible list: title, small lines under it, a badge on the other side. */
function Item({ title: heading, lines, badge, onPress }: { title: string; lines: string[]; badge?: ReactNode; onPress?: () => void }) {
  return (
    <Pressable disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} onPress={onPress}
      style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: C.text, textAlign: 'right' }}>{heading}</Text>
        {lines.map((l) => <Text key={l} style={{ fontSize: 13, color: C.textMuted, textAlign: 'right' }}>{l}</Text>)}
      </View>
      {badge}
    </Pressable>
  );
}
