// "Next month" on a member's page: add, change or cancel next month's membership without touching the current one.
// Cancelling keeps her registrations (the admin sees which ones before confirming).
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { PlanPicker } from '@/components/plan-picker';
import { Badge, Btn, C, Card, ErrorText, Label, Muted } from '@/components/ui';
import { addDays, dayShort, fullDate, israelToDate, shortDate, timeLabel, ymdOf } from '@/lib/dates';
import { type MemberOverview } from '@/lib/members';
import { periodLabel, type Month } from '@/lib/membership-months';
import { choiceOf, planColumns, validChoice, type PlanChoice } from '@/lib/plans';
import { supabase } from '@/lib/supabase';

type Registration = { id: string; status: 'booked' | 'waitlist' | 'offered'; classes: { starts_at: string } };

export function NextMembershipCard({ member, month, onChanged }: { member: MemberOverview; month: Month; onChanged: () => Promise<void> | void }) {
  const { profile, membership, next } = member;
  const upcoming = next && next.id !== membership?.id ? next : null;
  const covered = !!next && !upcoming; // the current membership already reaches into next month
  const [regs, setRegs] = useState<Registration[] | null>(null);
  const [picked, setPicked] = useState<PlanChoice | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const m = month.name;
  // a personal number of entries is for the month it was given: a new month starts from 8 (or unlimited)
  const plan: PlanChoice = picked ?? (upcoming ? choiceOf(upcoming)
    : { kind: membership?.plan === 'unlimited' ? 'unlimited' : 'monthly_8', entries: null });
  const unchanged = !!upcoming && validChoice(plan) && planColumns(plan).plan === upcoming.plan
    && (upcoming.plan === 'unlimited' || planColumns(plan).entries_per_month === upcoming.entries_per_month);

  const loadRegs = useCallback(async () => {
    const { data, error } = await supabase.from('bookings').select('id, status, classes!inner(starts_at, status)')
      .eq('user_id', profile.id).neq('status', 'cancelled').eq('classes.status', 'scheduled')
      .gte('classes.starts_at', israelToDate(month.first, '00:00').toISOString())
      .lt('classes.starts_at', israelToDate(addDays(month.last, 1), '00:00').toISOString());
    const rows = error ? null : ((data as unknown as Registration[]) ?? []);
    rows?.sort((a, b) => a.classes.starts_at.localeCompare(b.classes.starts_at));
    setRegs(rows);
    return rows;
  }, [profile.id, month.first, month.last]);
  useEffect(() => { loadRegs(); }, [loadRegs]);

  async function run(done: string, fn: () => Promise<{ error: unknown }>) {
    setBusy(true);
    setMsg(null);
    let error: unknown = null;
    try {
      ({ error } = await fn());
    } catch (e) {
      error = e;
    }
    setMsg(error ? { ok: false, text: 'משהו השתבש. בדקי את המנוי ונסי שוב.' } : { ok: true, text: done });
    setPicked(null);
    setConfirming(false);
    await onChanged();
    await loadRegs();
    setBusy(false);
  }

  const add = () => run(`נוסף מנוי ל${m}.`, async () => supabase.from('memberships').insert({
    user_id: profile.id, ...planColumns(plan),
    starts_on: month.first, ends_on: month.last, status: 'active',
  }));

  const save = () => run('השינוי נשמר.', async () => {
    const columns = planColumns(plan);
    const changed = await supabase.from('memberships').update(columns).eq('id', upcoming!.id);
    // only a move from unlimited changes registrations; a new number of entries leaves them as they are
    if (changed.error || columns.plan !== 'monthly_8' || upcoming!.plan === 'monthly_8') return changed;
    // moving to 8 entries: her registrations for that month count against them
    const rows = await loadRegs();
    if (!rows) return { error: 'bookings' };
    const booked = rows.filter((r) => r.status === 'booked').map((r) => r.id);
    return booked.length ? supabase.from('bookings').update({ charged: true }).in('id', booked) : changed;
  });

  const cancel = () => run(`מנוי ${m} בוטל.`, async () => supabase.from('memberships').update({ status: 'ended' }).eq('id', upcoming!.id));

  const chips = (
    <>
      <Label>סוג מנוי</Label>
      <PlanPicker value={plan} onChange={setPicked} />
    </>
  );
  const count = regs?.length ?? 0;
  const when = (r: Registration) => {
    const day = ymdOf(new Date(r.classes.starts_at));
    return `${dayShort(day)} ${shortDate(day)} ב־${timeLabel(r.classes.starts_at)}${r.status === 'booked' ? '' : ' (רשימת המתנה)'}`;
  };

  return (
    <Card>
      <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>המנוי הבא · {m}</Text>
      {covered ? (
        <Muted>המנוי הנוכחי בתוקף עד {fullDate(next!.ends_on)}, כך שהוא מכסה גם את {m}.</Muted>
      ) : upcoming ? (
        <>
          {upcoming.status === 'frozen' && <View style={{ alignItems: 'flex-start' }}><Badge label="מוקפא" tone="orange" /></View>}
          {chips}
          <Muted>
            בתוקף {periodLabel(upcoming)}
            {count === 1 ? ` · רשומה לאימון אחד ב${m}` : count > 1 ? ` · רשומה ל־${count} אימונים ב${m}` : ''}
          </Muted>
          {!confirming ? (
            <>
              <Btn label="שמירת השינוי" busy={busy} disabled={unchanged || !validChoice(plan)} onPress={save} />
              <Btn label={`ביטול מנוי ${m}`} variant="danger" disabled={busy}
                onPress={async () => { setMsg(null); await loadRegs(); setConfirming(true); }} />
            </>
          ) : (
            <>
              <View style={{ backgroundColor: '#F5E7CF', borderRadius: 18, padding: 14, gap: 4 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: C.warning, textAlign: 'right' }}>לבטל את מנוי {m}?</Text>
                {regs === null && <Text style={{ fontSize: 14, color: C.warning, textAlign: 'right' }}>לא הצלחנו לבדוק אם היא רשומה לאימונים ב{m}.</Text>}
                {count > 0 && (
                  <>
                    <Text style={{ fontSize: 14, lineHeight: 22, color: C.warning, textAlign: 'right' }}>
                      {profile.first_name} רשומה {count === 1 ? 'לאימון אחד' : `ל־${count} אימונים`}: {regs!.map(when).join(', ')}.
                    </Text>
                    <Text style={{ fontSize: 14, lineHeight: 22, color: C.warning, textAlign: 'right' }}>
                      <Text style={{ fontWeight: '700' }}>ההרשמות יישארו. </Text>אם צריך, מבטלים אותן במסך האימון.
                    </Text>
                  </>
                )}
              </View>
              <Btn label="כן, לבטל את המנוי" variant="danger" busy={busy} onPress={cancel} />
              <Btn label="להשאיר" variant="secondary" disabled={busy} onPress={() => setConfirming(false)} />
            </>
          )}
        </>
      ) : (
        <>
          <Muted>עדיין אין ל{profile.first_name} מנוי ל{m}, ולכן היא לא יכולה להירשם לאימונים ב{m}.</Muted>
          {chips}
          <Btn label={`הוספת מנוי ל${m}`} busy={busy} disabled={!validChoice(plan)} onPress={add} />
        </>
      )}
      {msg && (msg.ok ? <Text style={{ color: C.success, textAlign: 'right' }}>{msg.text}</Text> : <ErrorText>{msg.text}</ErrorText>)}
    </Card>
  );
}
