// An invitation that nobody has used yet. The admin can fix a typo (name or email) or cancel it.
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Field } from '@/components/field';
import { LinkBtn } from '@/components/recipe-parts';
import { Badge, Btn, C, Card, ErrorText } from '@/components/ui';
import { birthInputOf, formatBirthInput, needsParent, parseBirthInput } from '@/lib/birth';
import { fullDate, shortDate, todayYmd } from '@/lib/dates';
import type { Invite } from '@/lib/members';
import { monthName } from '@/lib/membership-months';
import { planLabel } from '@/lib/plans';
import { supabase } from '@/lib/supabase';

export function PendingInvite({ invite, onChanged }: { invite: Invite; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [first, setFirst] = useState(invite.first_name);
  const [last, setLast] = useState(invite.last_name ?? '');
  const [email, setEmail] = useState(invite.email);
  const [phone, setPhone] = useState(invite.phone ?? '');
  const [birth, setBirth] = useState(birthInputOf(invite.birth_date));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanEmail = email.trim().toLowerCase();
  const birthDate = parseBirthInput(birth);
  const valid = first.trim().length > 0 && /^\S+@\S+\.\S+$/.test(cleanEmail) && birthDate !== null;

  function open() {
    setFirst(invite.first_name); setLast(invite.last_name ?? ''); setEmail(invite.email);
    setPhone(invite.phone ?? ''); setBirth(birthInputOf(invite.birth_date));
    setError(null); setConfirming(false); setEditing(true);
  }

  async function save() {
    setBusy(true);
    setError(null);
    // only these columns change, so the plan chosen in the invitation stays
    const born = (birthDate || null) !== (invite.birth_date ?? null) ? { birth_date: birthDate || null } : null;
    const { error: err } = await supabase.from('invites')
      .update({ email: cleanEmail, first_name: first.trim(), last_name: last.trim() || null, phone: phone.trim() || null, ...born })
      .eq('email', invite.email);
    setBusy(false);
    if (err) { setError(err.code === '23505' ? 'המייל הזה כבר הוזמן.' : 'לא הצלחנו לשמור. נסי שוב.'); return; }
    setEditing(false);
    onChanged();
  }

  async function markParent(approved: boolean) {
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.from('invites').update({ parent_approved_on: approved ? todayYmd() : null }).eq('email', invite.email);
    setBusy(false);
    if (err) { setError('לא הצלחנו לשמור. נסי שוב.'); return; }
    onChanged();
  }

  async function remove() {
    if (!confirming) { setConfirming(true); return; }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.from('invites').delete().eq('email', invite.email);
    setBusy(false);
    if (err) { setError('לא הצלחנו לבטל את ההזמנה. נסי שוב.'); return; }
    onChanged();
  }

  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: 0.8 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 16, color: C.text, textAlign: 'right' }}>{invite.first_name} {invite.last_name ?? ''}</Text>
          <Text style={{ fontSize: 13, color: C.textMuted, textAlign: 'right', writingDirection: 'ltr' }}>{invite.email}</Text>
          {invite.plan && (
            <Text style={{ fontSize: 13, color: C.textMuted, textAlign: 'right' }}>
              מנוי: {planLabel({ plan: invite.plan, entries_per_month: invite.plan_entries })}{invite.plan_month ? ` · ל${monthName(invite.plan_month)}` : ''}
            </Text>
          )}
        </View>
        <Badge label="הוזמנה · עוד לא נכנסה" tone="gray" />
      </View>

      {needsParent(invite.age) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <Badge label={invite.parent_approved_on ? `✓ אישור הורה ${shortDate(invite.parent_approved_on)}` : 'אישור הורה חסר'} tone={invite.parent_approved_on ? 'green' : 'alert'} />
          <LinkBtn label={invite.parent_approved_on ? 'ביטול הסימון' : 'קיבלתי אישור מההורה'} disabled={busy} onPress={() => markParent(!invite.parent_approved_on)} />
        </View>
      )}

      {editing ? (
        <>
          <Field label="שם פרטי" value={first} onChangeText={setFirst} />
          <Field label="שם משפחה (אופציונלי)" value={last} onChangeText={setLast} />
          <Field label="אימייל" ltr value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
          <Field label="טלפון (לא חובה)" ltr value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050-1234567" />
          <Field label="תאריך לידה (לא חובה)" ltr value={birth} onChangeText={(t) => setBirth(formatBirthInput(t))} placeholder="17/01/2003" />
          <Btn label="שמירת ההזמנה" busy={busy} disabled={!valid} onPress={save} />
          <Btn label="סגירה" variant="secondary" onPress={() => setEditing(false)} />
        </>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <LinkBtn label="עריכה" onPress={open} />
          <LinkBtn label={confirming ? 'בטוחה? לחצי שוב לביטול' : 'ביטול ההזמנה'} danger disabled={busy} onPress={remove} />
        </View>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </Card>
  );
}
