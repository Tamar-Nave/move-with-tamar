// One member, for the admin: the body of her page, and on a wide screen the panel beside the members list.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { Field } from '@/components/field';
import { NativePickerInput } from '@/components/form-inputs';
import { MemberInsights } from '@/components/member-insights';
import { NextMembershipCard } from '@/components/next-membership-card';
import { ExcellentBadge } from '@/components/profile-parts';
import { PlanPicker } from '@/components/plan-picker';
import { Badge, Btn, Card, C, ErrorText, Label, Loading, Muted, Title } from '@/components/ui';
import { birthInputOf, formatBirthInput, needsParent, parseBirthInput } from '@/lib/birth';
import { fullDate, shortDate, todayYmd, ymdOf } from '@/lib/dates';
import {
  endOfThisMonth, fetchMembersOverview, fullName, paymentReminderText, saveMemberPrivate, setPaidThisMonth, whatsAppUrl,
  type MemberOverview,
} from '@/lib/members';
import { setHealthApproved } from '@/lib/health';
import { monthOf, type Month } from '@/lib/membership-months';
import { planColumns, planLabel, validChoice, type PlanChoice } from '@/lib/plans';
import { deleteAvatarFile } from '@/lib/profile';
import { supabase } from '@/lib/supabase';

export function MemberDetail({ id, wide, before, refresh, onChanged, onDeleted }: {
  id: string;
  wide?: boolean; // two columns: the lists, and the membership cards beside them
  before?: ReactNode; // shown above her name once loaded
  refresh?: number; // changes when something about her was changed outside this component
  onChanged?: () => void; // she was changed here
  onDeleted?: () => void; // she was deleted here, with all her data
}) {
  const [m, setM] = useState<MemberOverview | null>(null);
  const [nextMonth, setNextMonth] = useState<Month | null>(null);
  const [plan, setPlan] = useState<PlanChoice>({ kind: 'monthly_8', entries: null });
  const [endsOn, setEndsOn] = useState(endOfThisMonth());
  const [phone, setPhone] = useState('');
  const [born, setBorn] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [deleting, setDeleting] = useState(false); // the "are you sure" is open
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetchMembersOverview();
    const found = r.members.find((x) => x.profile.id === id) ?? null;
    setM(found);
    setNextMonth(r.nextMonth);
    setPhone(found?.profile.phone ?? '');
    setBorn(birthInputOf(found?.birth?.date));
  }, [id]);
  useEffect(() => { load(); }, [load, refresh]);
  const changed = async () => { await load(); onChanged?.(); };

  async function remove() {
    setBusy(true);
    setDeleteError(null);
    const { error } = await supabase.rpc('admin_delete_member', { p_user: id });
    if (error) {
      setBusy(false);
      setDeleteError('לא הצלחנו למחוק. נסי שוב.');
      return;
    }
    await deleteAvatarFile(id); // the database can't remove the photo file itself
    setBusy(false);
    onDeleted?.();
  }

  async function run(label: string, fn: () => PromiseLike<{ error: unknown }>) {
    setBusy(true);
    setMsg(null);
    let error: unknown = null;
    try {
      ({ error } = await fn());
    } catch (e) {
      error = e;
    }
    setBusy(false);
    const detail = (error as { message?: string } | null)?.message;
    setMsg(error ? { ok: false, text: `משהו השתבש. נסי שוב.${detail ? ` (${detail})` : ''}` } : { ok: true, text: label });
    await changed();
  }

  if (!m || !nextMonth) return <Loading />;
  const { profile, membership, next, entriesLeft, bonusThisMonth, paidThisMonth, healthApproved, terms, birth } = m;
  const bornDate = parseBirthInput(born);
  const parentOn = birth?.parentApprovedOn ?? null;
  const upcoming = next && next.id !== membership?.id ? next : null; // a membership that has not started yet
  const waChatUrl = whatsAppUrl(phone);
  const waReminderUrl = whatsAppUrl(phone, paymentReminderText(profile.first_name));

  const saveMembership = () => {
    if (upcoming && endsOn >= upcoming.starts_on) {
      setMsg({ ok: false, text: `כבר יש לה מנוי ל${nextMonth.name}. בחרי תאריך לפני ${fullDate(upcoming.starts_on)}.` });
      return;
    }
    run('המנוי נשמר.', async () => {
      const today = todayYmd();
      // end any current plan (never one that has not started yet), then start the new one
      const end = await supabase.from('memberships').update({ status: 'ended' })
        .eq('user_id', id).in('status', ['active', 'frozen']).lte('starts_on', today);
      if (end.error) return end;
      // A new membership counts from the 1st of the month. Replacing the current one starts today, after the old one.
      return supabase.from('memberships').insert({ user_id: id, ...planColumns(plan), ends_on: endsOn, starts_on: membership ? today : monthOf(today).first });
    });
  };

  const savePhone = () => run('הטלפון נשמר.', () => supabase.from('profiles').update({ phone: phone.trim() || null }).eq('id', id));
  const togglePaid = () => run(paidThisMonth ? 'סומן שעדיין לא שילמה.' : 'סומן ששילמה החודש.',
    () => setPaidThisMonth(id, !paidThisMonth));
  const healthBadge = healthApproved !== null && (
    <Pressable accessibilityRole="button" accessibilityLabel={healthApproved ? 'ביטול אישור הצהרת הבריאות' : 'אישור הצהרת הבריאות'}
      disabled={busy} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} style={{ minHeight: 44, justifyContent: 'center' }}
      onPress={() => run(healthApproved ? 'אישור ההצהרה בוטל.' : 'הצהרת הבריאות אושרה.', () => setHealthApproved(id, !healthApproved))}>
      <Badge label={healthApproved ? '✓ הצהרה' : 'חסרה הצהרה'} tone={healthApproved ? 'green' : 'red'} />
    </Pressable>
  );

  const saveBirth = () => run('תאריך הלידה נשמר.', () => saveMemberPrivate(id, { birth_date: bornDate || null, birth_changed_at: null }));
  const seenBirthChange = () => run('סומן שראית.', () => saveMemberPrivate(id, { birth_changed_at: null }));
  const markParent = () => run(parentOn ? 'הסימון בוטל.' : 'אישור ההורה סומן.',
    () => saveMemberPrivate(id, { parent_approved_on: parentOn ? null : todayYmd() }));
  const termsBadge = terms && <Badge label={terms.on ? `✓ תקנון ${shortDate(ymdOf(new Date(terms.on)))}` : 'לא אישרה תקנון'} tone={terms.on ? 'green' : 'red'} />;

  const cards = (
    <>
      <Card>
        <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>המנוי הנוכחי</Text>
        {membership ? (
          <>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Badge label={planLabel(membership)} tone="brand" />
              {membership.status === 'frozen' && <Badge label="מוקפא" tone="orange" />}
              {paidThisMonth !== null && (
                <Pressable accessibilityRole="button" accessibilityLabel={paidThisMonth ? 'סימון שעדיין לא שילמה' : 'סימון ששילמה החודש'}
                  disabled={busy} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} style={{ minHeight: 44, justifyContent: 'center' }}
                  onPress={togglePaid}>
                  <Badge label={paidThisMonth ? '✓ שולם' : 'לא שולם'} tone={paidThisMonth ? 'green' : 'red'} />
                </Pressable>
              )}
              {healthBadge}
              {termsBadge}
            </View>
            <Muted>בתוקף עד {fullDate(membership.ends_on)}{entriesLeft !== null ? ` · נשארו ${entriesLeft} כניסות החודש (כולל ${bonusThisMonth} שהוספת החודש)` : ''}</Muted>
            {membership.plan === 'monthly_8' && (
              <Btn label="+ הוספת כניסה אחת" variant="secondary" busy={busy}
                onPress={() => run('נוספה כניסה לחודש הזה.', () => supabase.rpc('admin_add_entry', { p_membership: membership.id }))} />
            )}
            {membership.status === 'active'
              ? <Btn label="הקפאת המנוי" variant="secondary" busy={busy} onPress={() => run('המנוי הוקפא.', () => supabase.from('memberships').update({ status: 'frozen' }).eq('id', membership.id))} />
              : <Btn label="ביטול ההקפאה" variant="secondary" busy={busy} onPress={() => run('ההקפאה בוטלה.', () => supabase.from('memberships').update({ status: 'active' }).eq('id', membership.id))} />}
            <Btn label="סיום המנוי" variant="danger" busy={busy} onPress={() => run('המנוי הסתיים.', () => supabase.from('memberships').update({ status: 'ended' }).eq('id', membership.id))} />
          </>
        ) : (
          <>
            <Muted>{upcoming?.status === 'active'
              ? `אין לה מנוי פעיל כרגע. יש לה מנוי ל${nextMonth.name}, והיא יכולה להירשם לאימונים של ${nextMonth.name}.`
              : 'אין מנוי פעיל. בלי מנוי היא לא יכולה להירשם לאימונים.'}</Muted>
            {(healthBadge || termsBadge) && <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>{healthBadge}{termsBadge}</View>}
          </>
        )}
        {msg && (msg.ok ? <Text style={{ color: C.success, textAlign: 'right' }}>{msg.text}</Text> : <ErrorText>{msg.text}</ErrorText>)}
      </Card>

      <NextMembershipCard member={m} month={nextMonth} onChanged={changed} />

      <Card>
        <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>{membership ? 'החלפת המנוי הנוכחי' : 'הפעלת מנוי'}</Text>
        <Label>סוג מנוי</Label>
        <PlanPicker value={plan} onChange={(v) => { if (v.kind !== plan.kind) setEndsOn(endOfThisMonth()); setPlan(v); }} />
        <Label>בתוקף עד</Label>
        <NativePickerInput type="date" label="בתוקף עד" value={endsOn} onChange={setEndsOn} />
        <Muted>המנויים נספרים לפי חודש קלנדרי. כאן משנים רק את המנוי של עכשיו; את {nextMonth.name} מנהלים בכרטיס ״המנוי הבא״. תשלום מסמנים בכל חודש מחדש.</Muted>
        <Btn label="שמירת מנוי" busy={busy} disabled={!/^\d{4}-\d{2}-\d{2}$/.test(endsOn) || !validChoice(plan)} onPress={saveMembership} />
      </Card>

      <Card>
        <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>טלפון ווואטסאפ</Text>
        <Field label="טלפון" ltr value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050-1234567" />
        <Btn label="שמירת טלפון" variant="secondary" busy={busy} disabled={phone.trim() === (profile.phone ?? '')} onPress={savePhone} />
        {waChatUrl ? (
          <>
            <Btn label="💬 פתיחת צ'אט בוואטסאפ" variant="secondary" onPress={() => Linking.openURL(waChatUrl)} />
            {paidThisMonth === false && waReminderUrl && (
              <Btn label="💬 תזכורת תשלום בוואטסאפ" onPress={() => Linking.openURL(waReminderUrl)} />
            )}
          </>
        ) : <Muted>אין מספר טלפון שמור, אז אי אפשר לפתוח וואטסאפ. הוסיפי מספר למעלה ושמרי.</Muted>}
      </Card>

      {birth && (
        <Card>
          <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>תאריך לידה</Text>
          <Field label="תאריך לידה" ltr value={born} onChangeText={(t) => setBorn(formatBirthInput(t))} placeholder="17/01/2003" />
          {born.length === 10 && bornDate === null && <ErrorText>התאריך לא תקין.</ErrorText>}
          <Muted>רק את רואה אותו.</Muted>
          <Btn label="שמירת תאריך לידה" variant="secondary" busy={busy} disabled={bornDate === null || (bornDate || null) === (birth.date ?? null)} onPress={saveBirth} />
        </Card>
      )}

      {msg && (msg.ok ? <Text style={{ color: C.success, textAlign: 'right' }}>{msg.text}</Text> : <ErrorText>{msg.text}</ErrorText>)}

      {!profile.is_admin && (deleting ? (
        <Card style={{ gap: 10 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>למחוק את {fullName(profile)}?</Text>
          <Muted>כל הנתונים שלה יימחקו ואי אפשר לשחזר.</Muted>
          {deleteError && <ErrorText>{deleteError}</ErrorText>}
          <Btn label="כן, למחוק" variant="danger" busy={busy} onPress={remove} />
          <Btn label="ביטול" variant="secondary" onPress={() => { setDeleting(false); setDeleteError(null); }} />
        </Card>
      ) : <Btn label="מחיקת המתאמנת" variant="danger" onPress={() => setDeleting(true)} />)}
    </>
  );

  return (
    <>
      {before}
      <View>
        <Title>{fullName(profile)}</Title>
        <Text style={{ fontSize: 14, color: C.textMuted, textAlign: 'right', writingDirection: 'ltr' }}>{profile.email}</Text>
        {!profile.is_admin && !!profile.created_at && (
          <Text style={{ fontSize: 14, color: C.textMuted, textAlign: 'right', marginTop: 2 }}>הצטרפה ב־{fullDate(ymdOf(new Date(profile.created_at)))}</Text>
        )}
        {birth?.date && (
          <Text style={{ fontSize: 14, color: C.textMuted, textAlign: 'right', marginTop: 2 }}>בת {birth.age} · תאריך לידה {fullDate(birth.date)}</Text>
        )}
        {m.excellent && <View style={{ flexDirection: 'row', marginTop: 8 }}><ExcellentBadge /></View>}
      </View>

      {birth && needsParent(birth.age) && (
        <Card>
          <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>אישור הורה</Text>
          <View style={{ flexDirection: 'row' }}><Badge label={parentOn ? `✓ אישור הורה ${shortDate(parentOn)}` : 'אישור הורה חסר'} tone={parentOn ? 'green' : 'alert'} /></View>
          {!parentOn && <Muted>ההורה צריך לשלוח לך אישור בוואטסאפ.</Muted>}
          <Btn label={parentOn ? 'ביטול הסימון' : 'קיבלתי אישור מההורה'} variant={parentOn ? 'secondary' : 'primary'} busy={busy} onPress={markParent} />
        </Card>
      )}

      {birth?.changedAt && (
        <Card>
          <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>עדכנה תאריך לידה</Text>
          <View style={{ flexDirection: 'row' }}><Badge label={`${shortDate(ymdOf(new Date(birth.changedAt)))} · ${birth.date ? fullDate(birth.date) : 'בלי תאריך'}`} tone="red" /></View>
          <Muted>היא שינתה את התאריך בעצמה, בפרופיל. אישור ההורה לא השתנה.</Muted>
          <Btn label="ראיתי" variant="secondary" busy={busy} onPress={seenBirthChange} />
        </Card>
      )}

      {wide
        ? <MemberInsights member={m} nextMonth={nextMonth} beside={cards} />
        : <><MemberInsights member={m} nextMonth={nextMonth} />{cards}</>}
    </>
  );
}
