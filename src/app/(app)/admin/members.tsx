import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Field } from '@/components/field';
import { MemberDetail } from '@/components/member-detail';
import { PaymentCard } from '@/components/payment-card';
import { PendingInvite } from '@/components/pending-invite';
import { PlanPicker } from '@/components/plan-picker';
import { ExcellentBadge, MedalBadge } from '@/components/profile-parts';
import { RenewalCard } from '@/components/renewal-card';
import { Badge, BackLink, Btn, Card, Chip, C, ErrorText, IconBtn, Label, Loading, Muted, Screen, Title } from '@/components/ui';
import {
  fetchMembersOverview, fullName, paymentReminderText, setPaidThisMonth, whatsAppUrl,
  type Invite, type MemberOverview,
} from '@/lib/members';
import { healthReminderText, setHealthApproved } from '@/lib/health';
import { monthName, type Month } from '@/lib/membership-months';
import { planColumns, planLabel, validChoice, type PlanChoice } from '@/lib/plans';
import { ageOn, formatBirthInput, needsParent, parseBirthInput } from '@/lib/birth';
import { addDays } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import { GLASS, webOnly } from '@/lib/theme';
import { useWideAdmin } from '@/lib/use-wide-admin';

export default function MembersScreen() {
  const router = useRouter();
  const [members, setMembers] = useState<MemberOverview[] | null>(null);
  const [pending, setPending] = useState<Invite[]>([]);
  const [nextMonth, setNextMonth] = useState<Month | null>(null);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [birth, setBirth] = useState('');
  const [birthAge, setBirthAge] = useState<number | null>(null); // set while typing
  const [invitePlan, setInvitePlan] = useState<PlanChoice>({ kind: 'none', entries: null });
  const [fromNext, setFromNext] = useState(false); // the membership starts next month
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);
  // wide screen only
  const wide = useWideAdmin();
  const params = useLocalSearchParams<{ id?: string }>();
  const [search, setSearch] = useState('');
  const [inviting, setInviting] = useState(false);
  const [refresh, setRefresh] = useState(0); // the list changed someone, so the panel beside it reloads

  const load = useCallback(async () => {
    const r = await fetchMembersOverview();
    setMembers(r.members);
    setPending(r.pending);
    setNextMonth(r.nextMonth);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const changedHere = async () => { await load(); setRefresh((n) => n + 1); };

  async function togglePaid(m: MemberOverview, next: boolean) {
    setToggleError(null);
    setMembers((prev) => prev?.map((x) => (x.profile.id === m.profile.id ? { ...x, paidThisMonth: next } : x)) ?? prev);
    let error: unknown = null;
    try {
      ({ error } = await setPaidThisMonth(m.profile.id, next));
    } catch (e) {
      error = e;
    }
    if (error) {
      setToggleError(`לא הצלחנו לעדכן את ${fullName(m.profile)}. נסי שוב, ואם זה חוזר תגידי לי.`);
      load(); // revert to the real state
    } else setRefresh((n) => n + 1);
  }

  async function toggleHealth(m: MemberOverview, next: boolean) {
    setToggleError(null);
    setMembers((prev) => prev?.map((x) => (x.profile.id === m.profile.id ? { ...x, healthApproved: next } : x)) ?? prev);
    let error: unknown = null;
    try {
      ({ error } = await setHealthApproved(m.profile.id, next));
    } catch (e) {
      error = e;
    }
    if (error) {
      setToggleError(`לא הצלחנו לעדכן את ${fullName(m.profile)}. נסי שוב, ואם זה חוזר תגידי לי.`);
      load(); // revert to the real state
    } else setRefresh((n) => n + 1);
  }

  const cleanEmail = email.trim().toLowerCase();
  const birthDate = parseBirthInput(birth);
  const valid = first.trim().length > 0 && /^\S+@\S+\.\S+$/.test(cleanEmail) && validChoice(invitePlan) && birthDate !== null;
  const typeBirth = (text: string) => {
    const shown = formatBirthInput(text);
    setBirth(shown);
    const ymd = parseBirthInput(shown);
    setBirthAge(ymd ? ageOn(ymd) : null);
  };
  const thisName = nextMonth ? monthName(addDays(nextMonth.first, -1)) : '';
  const withPlan = invitePlan.kind !== 'none';

  async function invite() {
    setBusy(true);
    setMsg(null);
    const chosen = withPlan ? planColumns(invitePlan) : null;
    const { error } = await supabase.from('invites').insert({
      email: cleanEmail, first_name: first.trim(), last_name: last.trim() || null,
      plan: chosen?.plan ?? null,
      plan_entries: invitePlan.kind === 'custom' ? invitePlan.entries : null,
      plan_month: withPlan && fromNext ? nextMonth?.first ?? null : null,
      ...(birthDate ? { birth_date: birthDate } : null),
      phone: phone.trim() || null,
    });
    setBusy(false);
    if (error) setMsg({ ok: false, text: error.code === '23505' ? 'המייל הזה כבר הוזמן.' : 'לא הצלחנו לשמור את ההזמנה.' });
    else {
      const planNote = !chosen ? '' : ` עם מנוי ${planLabel(chosen)}${fromNext && nextMonth ? ` ל${nextMonth.name}` : ' פעיל מהרגע שתיכנס'}`;
      setMsg({ ok: true, text: `${first.trim()} הוזמנה${planNote}. היא יכולה להיכנס לאפליקציה עם המייל הזה.` });
      setFirst(''); setLast(''); setEmail(''); setPhone(''); setInvitePlan({ kind: 'none', entries: null }); setFromNext(false); typeBirth('');
      load();
    }
  }

  const selected = !wide || !members ? null
    : members.find((x) => x.profile.id === params.id) ?? members.find((x) => !x.profile.is_admin) ?? members[0] ?? null;
  const wanted = wide ? search.trim().toLowerCase() : '';
  const found = (name: string) => !wanted || name.toLowerCase().includes(wanted);
  const shown = members?.filter((x) => found(fullName(x.profile)));
  const waiting = pending.filter((i) => found(fullName(i)));

  const renewal = members && nextMonth && <RenewalCard members={members} month={nextMonth} onChanged={changedHere} />;

  const payments = members && <PaymentCard members={members} onChanged={changedHere} />;

  const asked = members?.filter((x) => x.terms) ?? [];
  const approvals = asked.length > 0 && (
    <Card style={{ gap: 4 }}>
      <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>תקנון ופרטיות</Text>
      <Muted>אישרו {asked.filter((x) => x.terms?.on).length} מתוך {asked.length}</Muted>
    </Card>
  );

  const inviteCard = (
    <Card>
      <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>הזמנת מתאמנת חדשה</Text>
      <Muted>רק מי שהוזמנה יכולה להיכנס לאפליקציה. אחרי ההזמנה היא נכנסת עם המייל, ושם את מגדירה לה מנוי.</Muted>
      <Field label="שם פרטי" value={first} onChangeText={setFirst} />
      <Field label="שם משפחה (אופציונלי)" value={last} onChangeText={setLast} />
      <Field label="אימייל" ltr value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      <Field label="טלפון (לא חובה)" ltr value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050-1234567" />
      <Field label="תאריך לידה (לא חובה)" ltr value={birth} onChangeText={typeBirth} placeholder="17/01/2003" />
      {birth.length === 10 && birthDate === null && <ErrorText>התאריך לא תקין.</ErrorText>}
      {needsParent(birthAge) && <View style={{ flexDirection: 'row' }}><Badge label={`בת ${birthAge} · צריך אישור הורה`} tone="alert" /></View>}
      <Label>מנוי (אופציונלי — כדי שתוכל להירשם לאימון מיד כשהיא נכנסת)</Label>
      <PlanPicker allowNone value={invitePlan} onChange={setInvitePlan} />
      {withPlan && nextMonth && (
        <>
          <Label>המנוי לחודש</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label={thisName} selected={!fromNext} onPress={() => setFromNext(false)} />
            <Chip label={nextMonth.name} selected={fromNext} onPress={() => setFromNext(true)} />
          </View>
          <Muted>{fromNext
            ? `המנוי יהיה ל${nextMonth.name}. היא לא תוכל להירשם לאימונים של ${thisName}.`
            : 'המנוי יהיה בתוקף עד סוף החודש שבו תיכנס לראשונה, ואפשר לחדש אותו מראש לחודש הבא.'}</Muted>
        </>
      )}
      {msg && (msg.ok ? <Text style={{ color: C.success, textAlign: 'right' }}>{msg.text}</Text> : <ErrorText>{msg.text}</ErrorText>)}
      <Btn label="הזמנה" busy={busy} disabled={!valid} onPress={invite} />
    </Card>
  );

  const memberRow = (row: MemberOverview) => {
    const { profile, membership, next, entriesLeft, paidThisMonth, held, healthApproved, excellent, terms, birth: details } = row;
    const unpaid = paidThisMonth === false;
    const chosen = wide && profile.id === selected?.profile.id;
    return (
      <Pressable key={profile.id} accessibilityRole="button" {...(chosen ? { 'aria-current': true } : null)}
        onPress={() => (wide ? router.setParams({ id: profile.id }) : router.push(`/admin/member/${profile.id}` as never))}>
        <Card style={[{ flexDirection: 'row', alignItems: 'center', gap: 12 }, chosen && chosenRow]}>
          <View style={{ width: 44, height: 44, borderRadius: 16, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 17, fontWeight: '600', color: C.primary }}>{profile.first_name.slice(0, 1)}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: unpaid ? C.danger : C.text, textAlign: 'right' }}>
              {fullName(profile)}{profile.is_admin ? ' (מנהלת)' : ''}
            </Text>
            <Text style={{ fontSize: 13, color: C.textMuted, textAlign: 'right' }}>
              {membership ? `${planLabel(membership)}${entriesLeft !== null ? ` · נשארו ${entriesLeft}` : ''}` : 'אין מנוי פעיל'}
            </Text>
            {(excellent || row.medal) && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {excellent && <ExcellentBadge />}
                {row.medal && <MedalBadge />}
              </View>
            )}
          </View>
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            {!membership ? <Badge label="ללא מנוי" tone="gray" />
              : membership.status === 'frozen' ? <Badge label="מוקפא" tone="orange" />
              : held && unpaid ? <Badge label="ההרשמה מושהית" tone="orange" />
              : entriesLeft !== null && entriesLeft <= 1 ? <Badge label="כמעט נגמר" tone="orange" />
              : <Badge label="פעיל" tone="green" />}
            {nextMonth && next && next.id !== membership?.id && next.status === 'active' && <Badge label={`${nextMonth.name} ✓`} tone="brand" />}
            {paidThisMonth !== null && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {unpaid && (
                  <IconBtn icon="logo-whatsapp" label={`וואטסאפ ל${profile.first_name} - תזכורת תשלום`}
                    onPress={(e) => {
                      e?.stopPropagation?.();
                      const url = whatsAppUrl(profile.phone, paymentReminderText(profile.first_name));
                      if (url) Linking.openURL(url);
                    }} />
                )}
                <Pressable accessibilityRole="button" accessibilityLabel={unpaid ? 'סימון ששילמה החודש' : 'סימון שלא שילמה החודש'}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                  onPress={(e) => { e.stopPropagation?.(); togglePaid(row, !paidThisMonth); }}>
                  <Badge label={paidThisMonth ? '✓ שולם' : 'לא שולם'} tone={paidThisMonth ? 'green' : 'red'} />
                </Pressable>
              </View>
            )}
            {healthApproved !== null && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {!healthApproved && (
                  <IconBtn icon="logo-whatsapp" label={`וואטסאפ ל${profile.first_name} - תזכורת הצהרת בריאות`}
                    onPress={(e) => {
                      e?.stopPropagation?.();
                      const url = whatsAppUrl(profile.phone, healthReminderText(profile.first_name));
                      if (url) Linking.openURL(url);
                    }} />
                )}
                <Pressable accessibilityRole="button" accessibilityLabel={healthApproved ? `ביטול אישור הצהרת הבריאות של ${profile.first_name}` : `אישור הצהרת הבריאות של ${profile.first_name}`}
                  hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}
                  style={{ minHeight: 36, justifyContent: 'center' }}
                  onPress={(e) => { e.stopPropagation?.(); toggleHealth(row, !healthApproved); }}>
                  <Badge label={healthApproved ? '✓ הצהרה' : 'חסרה הצהרה'} tone={healthApproved ? 'green' : 'red'} />
                </Pressable>
              </View>
            )}
            {terms && <Badge label={terms.on ? '✓ תקנון' : 'לא אישרה תקנון'} tone={terms.on ? 'green' : 'red'} />}
            {details && needsParent(details.age) && (
              <Badge label={details.parentApprovedOn ? '✓ אישור הורה' : 'אישור הורה חסר'} tone={details.parentApprovedOn ? 'green' : 'alert'} />
            )}
            {details?.changedAt && <Badge label="עדכנה תאריך לידה" tone="red" />}
          </View>
        </Card>
      </Pressable>
    );
  };

  const pendingCards = waiting.map((i) => <PendingInvite key={i.email} invite={i} onChanged={load} />);

  if (wide) {
    // two parts that scroll on their own, so a member far down the list still opens in view
    return (
      <SafeAreaView style={[{ flex: 1, flexDirection: 'row' }, GLASS.screen]}>
        <ScrollView style={{ flexGrow: 0, flexShrink: 0, width: 390 }} contentContainerStyle={{ padding: 20, gap: 12 }} keyboardShouldPersistTaps="handled">
          <Title>מתאמנות ומנויים</Title>
          {renewal}
          {payments}
          {approvals}
          <Field label="חיפוש מתאמנת" placeholder="חיפוש לפי שם" value={search} onChangeText={setSearch} />
          <Btn label={inviting ? 'סגירת ההזמנה' : '+ הזמנת מתאמנת חדשה'} variant="secondary" onPress={() => setInviting(!inviting)} />
          {inviting && inviteCard}
          {toggleError && <ErrorText>{toggleError}</ErrorText>}
          {!members && <Loading />}
          {shown?.map(memberRow)}
          {!!wanted && shown?.length === 0 && waiting.length === 0 && <Muted>לא נמצאה מתאמנת בשם הזה.</Muted>}
          {pendingCards}
        </ScrollView>
        <ScrollView key={selected?.profile.id} style={{ flex: 1 }} contentContainerStyle={{ alignItems: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ width: '100%', maxWidth: 920, padding: 20, gap: 14 }}>
            {selected && <MemberDetail key={selected.profile.id} id={selected.profile.id} wide refresh={refresh} onChanged={load} onDeleted={() => { router.setParams({ id: '' }); load(); }} />}
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <Screen>
      <BackLink label="חזרה לניהול" onPress={() => router.back()} />
      <Title>מתאמנות ומנויים</Title>

      {renewal}

      {payments}

      {approvals}

      {inviteCard}

      {toggleError && <ErrorText>{toggleError}</ErrorText>}

      {!members && <Loading />}
      {members?.map(memberRow)}

      {pendingCards}
    </Screen>
  );
}

/** The member shown beside the list. */
const chosenRow = { borderColor: C.primary, borderWidth: 1.5, ...webOnly({ backgroundImage: 'linear-gradient(#FBF0E6, #FBF0E6)' }) };
