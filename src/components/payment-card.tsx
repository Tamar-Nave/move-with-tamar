// "Payment and pausing registration", on the members screen: the automatic switch, pausing by hand, and the three
// messages. Shows nothing before migration 035.
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { Field } from '@/components/field';
import { LinkBtn } from '@/components/recipe-parts';
import { Btn, C, Card, ErrorText, IconBtn, Muted } from '@/components/ui';
import { todayYmd } from '@/lib/dates';
import { fullName, whatsAppUrl, type MemberOverview } from '@/lib/members';
import { monthName } from '@/lib/membership-months';
import { fetchPaymentAdmin, holdRegistration, savePaymentSettings, type PaymentSettings, type Unpaid } from '@/lib/payments';
import { SAGE } from '@/lib/theme';

const title = { fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' } as const;
const line = { fontSize: 14, color: C.text, textAlign: 'right' } as const;

type Loaded = { settings: PaymentSettings; unpaid: Unpaid[]; day: number; month: string };

export function PaymentCard({ members, onChanged }: { members: MemberOverview[]; onChanged: () => Promise<void> | void }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [asked, setAsked] = useState<string[] | null>(null); // the ticked members, while confirming
  const [texts, setTexts] = useState<PaymentSettings | null>(null); // while editing the messages
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const r = await fetchPaymentAdmin();
    const today = todayYmd();
    setData(r && { ...r, day: Number(today.slice(8)), month: monthName(today) });
  }, []);
  // `members` changes when a payment is marked, and the list here follows it
  useEffect(() => { load(); }, [load, members]);

  if (!data) return null;
  const { settings, day, month } = data;
  const waiting = data.unpaid
    .map((u) => ({ ...u, member: members.find((m) => m.profile.id === u.user_id) }))
    .filter((u): u is Unpaid & { member: MemberOverview } => !!u.member && !u.member.held);
  const messageFor = (first: string) => settings.held_text.replaceAll('<שם>', first).replaceAll('<חודש>', month);

  async function run(done: string, fn: () => PromiseLike<{ error: unknown }>) {
    setBusy(true);
    setMsg(null);
    let failed = true;
    try {
      failed = !!(await fn()).error;
    } catch {
      // stays failed
    }
    setBusy(false);
    setMsg(failed ? { ok: false, text: 'לא הצלחנו לשמור. בדקי את החיבור ונסי שוב.' } : { ok: true, text: done });
    if (!failed) { setAsked(null); setTexts(null); await onChanged(); }
    await load();
  }

  const note = msg && (msg.ok ? <Text style={{ color: C.success, textAlign: 'right' }}>{msg.text}</Text> : <ErrorText>{msg.text}</ErrorText>);

  if (asked) {
    const chosen = waiting.filter((u) => asked.includes(u.user_id));
    return (
      <Card style={{ borderColor: C.primary, borderWidth: 2 }}>
        <Text style={title}>את מי להשהות?</Text>
        {waiting.map((u) => {
          const on = asked.includes(u.user_id);
          const url = u.has_push ? null : whatsAppUrl(u.member.profile.phone, messageFor(u.member.profile.first_name));
          return (
            <View key={u.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={fullName(u.member.profile)}
                onPress={() => setAsked(on ? asked.filter((x) => x !== u.user_id) : [...asked, u.user_id])}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
                <View style={{ width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: C.primary, backgroundColor: on ? C.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: '#fff', fontSize: 13 }}>{on ? '✓' : ''}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[line, { fontWeight: '600' }]}>{fullName(u.member.profile)}</Text>
                  <Muted>{month} לא שולם{u.has_push ? '' : ' · בלי התראות'}</Muted>
                </View>
              </Pressable>
              {url && <IconBtn icon="logo-whatsapp" label={`וואטסאפ ל${u.member.profile.first_name}`} onPress={() => Linking.openURL(url)} />}
            </View>
          );
        })}
        <View style={{ borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10, gap: 4 }}>
          <Muted>ההודעה שתישלח</Muted>
          <Text style={[line, { lineHeight: 22 }]}>{settings.held_text.replaceAll('<חודש>', month)}</Text>
        </View>
        {note}
        <Btn label={`כן, להשהות ${chosen.length}`} busy={busy} disabled={chosen.length === 0}
          onPress={() => run('ההרשמה הושהתה, וההודעה בדרך.', () => holdRegistration(chosen.map((u) => u.user_id)))} />
        <Btn label="ביטול" variant="secondary" disabled={busy} onPress={() => { setAsked(null); setMsg(null); }} />
      </Card>
    );
  }

  const fields: [keyof PaymentSettings & `${string}_text`, string][] = [
    ['warn_text', 'אזהרה, ב־8'], ['held_text', 'השהיה, ב־11'], ['open_text', 'אחרי שסימנת ״שולם״'],
  ];
  return (
    <Card>
      <Text style={title}>תשלום והשהיית הרשמה</Text>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: settings.auto_on }} aria-checked={settings.auto_on}
        accessibilityLabel="השהיה אוטומטית" disabled={busy}
        onPress={() => run(settings.auto_on ? 'ההשהיה האוטומטית כבויה.' : 'ההשהיה האוטומטית דלוקה.', () => savePaymentSettings({ auto_on: !settings.auto_on }))}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
        <View style={{ flex: 1 }}>
          <Text style={[line, { fontWeight: '600' }]}>השהיה אוטומטית</Text>
          <Muted>{settings.auto_on ? 'דלוק: אזהרה ב־8, השהיה ב־11' : 'כבוי. כשדלוק: אזהרה ב־8, השהיה ב־11'}</Muted>
        </View>
        <View style={{ width: 46, height: 27, borderRadius: 14, padding: 3, backgroundColor: settings.auto_on ? SAGE.main : '#D8CFBF', alignItems: settings.auto_on ? 'flex-end' : 'flex-start' }}>
          <View style={{ width: 21, height: 21, borderRadius: 11, backgroundColor: '#fff' }} />
        </View>
      </Pressable>
      {waiting.length > 0 ? (
        <>
          <Btn label={`השהיית מי שלא שילמה (${waiting.length})`} variant="secondary" disabled={day < 11}
            onPress={() => { setMsg(null); setAsked(waiting.map((u) => u.user_id)); }} />
          {day < 11 && <Muted>אפשר להשהות מה־11 בחודש.</Muted>}
        </>
      ) : <Muted>אין כרגע את מי להשהות.</Muted>}
      {note}
      {texts ? (
        <>
          <Muted>{'<שם>'} ו־{'<חודש>'} מתמלאים לבד.</Muted>
          {fields.map(([key, label]) => (
            <Field key={key} label={label} value={texts[key]} multiline maxLength={500}
              style={{ minHeight: 80, paddingVertical: 10, textAlignVertical: 'top' }}
              onChangeText={(t) => setTexts({ ...texts, [key]: t })} />
          ))}
          <Btn label="שמירה" busy={busy} disabled={fields.some(([key]) => !texts[key].trim())}
            onPress={() => run('ההודעות נשמרו.', () => savePaymentSettings({
              warn_text: texts.warn_text.trim(), held_text: texts.held_text.trim(), open_text: texts.open_text.trim(),
            }))} />
          <LinkBtn label="ביטול" onPress={() => setTexts(null)} />
        </>
      ) : <LinkBtn label="עריכת ההודעות" onPress={() => { setMsg(null); setTexts(settings); }} />}
    </Card>
  );
}
