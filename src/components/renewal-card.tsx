// "Renew everyone for next month", at the top of the members list. Same plan as now, from the 1st to the end of the
// month; this month's memberships are not touched. Frozen members and members without a membership are skipped.
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Btn, C, Card, ErrorText, Muted } from '@/components/ui';
import { fullDate, todayYmd } from '@/lib/dates';
import { fetchMembersOverview, fullName, type MemberOverview } from '@/lib/members';
import { nextMonthOf, renewalGroups, type Month } from '@/lib/membership-months';
import { DEFAULT_ENTRIES, planLabel } from '@/lib/plans';
import { SAGE, webOnly } from '@/lib/theme';
import { supabase } from '@/lib/supabase';

const title = { fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' } as const;
const line = { fontSize: 14, lineHeight: 22, color: C.text, textAlign: 'right' } as const;

export function RenewalCard({ members, month, onChanged }: { members: MemberOverview[]; month: Month; onChanged: () => Promise<void> | void }) {
  const [asked, setAsked] = useState<string[] | null>(null); // the members shown in the confirmation
  const [created, setCreated] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { eligible, frozen, none, renewed } = renewalGroups(members);
  const m = month.name;

  async function renew() {
    if (!asked) return;
    setBusy(true);
    setError(null);
    try {
      // read again just before writing, so nobody gets a second membership for the same month
      const now = await fetchMembersOverview();
      if (nextMonthOf(todayYmd()).first !== month.first) {
        setAsked(null);
        setError('התחלף חודש מאז שפתחת את המסך. בדקי שוב.');
      } else {
        const rows = renewalGroups(now.members).eligible
          .filter((x) => asked.includes(x.profile.id))
          .map((x) => ({
            user_id: x.profile.id, plan: x.membership!.plan, entries_per_month: DEFAULT_ENTRIES, // a personal number is not carried over
            starts_on: month.first, ends_on: month.last, status: 'active',
          }));
        const { error: err } = rows.length ? await supabase.from('memberships').insert(rows) : { error: null };
        if (err) setError('לא הצלחנו לחדש, ושום מנוי לא נוצר. נסי שוב.');
        else { setCreated(rows.length); setAsked(null); }
      }
      await onChanged();
    } catch {
      setError('משהו השתבש. רענני את המסך ובדקי אם המנויים נוצרו לפני שתנסי שוב.');
    }
    setBusy(false);
  }

  if (asked) {
    const chosen = eligible.filter((x) => asked.includes(x.profile.id));
    const byPlan = (['monthly_8', 'unlimited'] as const)
      .map((p) => ({ p, n: chosen.filter((x) => x.membership!.plan === p).length }))
      .filter((x) => x.n > 0);
    const personal = chosen.filter((x) => x.membership!.plan === 'monthly_8' && x.membership!.entries_per_month !== DEFAULT_ENTRIES);
    return (
      <Card style={{ borderColor: C.primary, borderWidth: 2 }}>
        <Text style={title}>{chosen.length === 1 ? `לחדש מנוי אחד ל${m}?` : `לחדש ${chosen.length} מנויים ל${m}?`}</Text>
        <Muted>אותו סוג מנוי כמו עכשיו, בתוקף {fullDate(month.first)} – {fullDate(month.last)}.</Muted>
        {byPlan.map((x) => (
          <View key={x.p} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={line}>{planLabel({ plan: x.p })}</Text>
            <Text style={[line, { fontWeight: '700' }]}>{x.n}</Text>
          </View>
        ))}
        {personal.length > 0 && (
          <Text style={line}>עם מספר כניסות אישי עכשיו, ויחודשו ל־8: {personal.map((x) => `${fullName(x.profile)} (${x.membership!.entries_per_month})`).join(', ')}. אפשר לשנות אחר כך בכרטיס ״המנוי הבא״.</Text>
        )}
        {(frozen.length > 0 || none.length > 0) && (
          <View style={{ borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 }}>
            <Text style={[line, { fontWeight: '700' }]}>לא יחודשו:</Text>
            {frozen.length > 0 && <Text style={line}>מוקפאות ({frozen.length}): {frozen.map((x) => fullName(x.profile)).join(', ')}</Text>}
            {none.length > 0 && <Text style={line}>בלי מנוי כרגע ({none.length}): {none.map((x) => fullName(x.profile)).join(', ')}</Text>}
          </View>
        )}
        <Muted>התשלום ל{m} מסומן החל מ־{fullDate(month.first)}, כמו היום.</Muted>
        {error && <ErrorText>{error}</ErrorText>}
        <Btn label="אישור וחידוש" busy={busy} disabled={chosen.length === 0} onPress={renew} />
        <Btn label="חזרה בלי לחדש" variant="secondary" disabled={busy} onPress={() => { setAsked(null); setError(null); }} />
      </Card>
    );
  }

  if (eligible.length === 0 && renewed.length === 0 && created === null && !error) return null;
  const waiting = eligible.length;
  return (
    <>
      {created !== null && created > 0 && (
        <Card style={[{ gap: 8, backgroundColor: SAGE.pale }, webOnly({ backgroundImage: 'none' })]}>
          <Text style={[title, { color: SAGE.deep }]}>{created === 1 ? `✓ נוצר מנוי אחד ל${m}` : `✓ נוצרו ${created} מנויים ל${m}`}</Text>
          <Muted style={{ color: SAGE.deep }}>אפשר לשנות או לבטל כל מנוי בעמוד המתאמנת. מתאמנת שתצטרף אחר כך תופיע כאן שוב לחידוש.</Muted>
        </Card>
      )}
      {waiting > 0 ? (
        <Card style={{ borderColor: C.primary, borderWidth: 2 }}>
          <Text style={title}>חידוש מנוי לחודש הבא</Text>
          <Muted>{m} · {waiting === 1 ? 'מתאמנת אחת עוד בלי מנוי' : `${waiting} מתאמנות עוד בלי מנוי`}. החידוש לא משנה את המנוי הנוכחי.</Muted>
          {error && <ErrorText>{error}</ErrorText>}
          <Btn label={`חידוש לכולן (${waiting})`} onPress={() => { setError(null); setCreated(null); setAsked(eligible.map((x) => x.profile.id)); }} />
        </Card>
      ) : (created === null || error) && (
        <Card style={{ gap: 8 }}>
          <Text style={title}>חידוש מנוי לחודש הבא</Text>
          <Muted>{m}</Muted>
          {renewed.length > 0 && <Muted>✓ {renewed.length === 1 ? 'מנוי אחד כבר מוכן' : `${renewed.length} מנויים כבר מוכנים`}. אין כרגע את מי לחדש.</Muted>}
          {error && <ErrorText>{error}</ErrorText>}
        </Card>
      )}
    </>
  );
}
