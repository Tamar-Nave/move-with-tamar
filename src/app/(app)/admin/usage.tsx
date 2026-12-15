// "נתוני שימוש": the owner's view of how the studio and the app are used (mockup: docs/features-dec13-mockup.html,
// part 3). View only.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Linking, Text, View } from 'react-native';

import { Btn, C, Card, Chip, ErrorText, IconBtn, Loading, Muted, Screen, Title } from '@/components/ui';
import { gridOf } from '@/components/wide-layout';
import { addDays, fullDate, todayYmd } from '@/lib/dates';
import { fullName, whatsAppUrl, type MemberOverview } from '@/lib/members';
import { monthName, monthOf } from '@/lib/membership-months';
import { GLASS } from '@/lib/theme';
import { fetchMonthStats, fetchNowStats, type MonthStats, type NowStats } from '@/lib/usage';
import { useWideAdmin } from '@/lib/use-wide-admin';

const TABS = [['classes', 'אימונים'], ['cancels', 'ביטולים'], ['app', 'אפליקציה'], ['quiet', 'לא נרשמו'], ['recipes', 'מתכונים']] as const;
type Tab = (typeof TABS)[number][0];
const SHORT_LIST = 3;

const heading = (text: string) => <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>{text}</Text>;
const line = (text: string) => <Text style={{ fontSize: 14.5, color: C.text, textAlign: 'right' }}>{text}</Text>;

function Tiles({ items }: { items: [string, string][] }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {items.map(([value, label]) => (
        <View key={label} style={{ ...GLASS.card, flex: 1, borderRadius: 20, paddingVertical: 10, paddingHorizontal: 4, alignItems: 'center' }}>
          <Text style={{ fontSize: 21, fontWeight: '600', color: C.text }}>{value}</Text>
          <Text style={{ fontSize: 12, color: C.textMuted, textAlign: 'center' }}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

/** One horizontal bar: name, track filled from the reading side, the number beside it. */
function Bar({ label, share, value }: { label: string; share: number; value: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text numberOfLines={2} style={{ width: 108, fontSize: 13, color: C.text, textAlign: 'right' }}>{label}</Text>
      <View style={{ flex: 1, height: 9, borderRadius: 4, backgroundColor: '#EFE8DA', flexDirection: 'row', overflow: 'hidden' }}>
        <View style={{ width: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%`, borderRadius: 4, backgroundColor: C.primary }} />
      </View>
      <Text style={{ width: 46, fontSize: 13, color: C.textMuted, textAlign: 'left' }}>{value}</Text>
    </View>
  );
}

/** A member with something said about her, and WhatsApp when there is a phone number. */
function Person({ member, note }: { member: MemberOverview; note?: string }) {
  const url = whatsAppUrl(member.profile.phone);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: C.text, textAlign: 'right' }}>{fullName(member.profile)}</Text>
        {!!note && <Text style={{ fontSize: 13, color: C.textMuted, textAlign: 'right' }}>{note}</Text>}
      </View>
      {url && <IconBtn icon="logo-whatsapp" label={`וואטסאפ ל${member.profile.first_name}`} onPress={() => Linking.openURL(url)} />}
    </View>
  );
}

export default function UsageScreen() {
  const wide = useWideAdmin();
  const [tab, setTab] = useState<Tab>('classes');
  const [today] = useState(todayYmd);
  const [month, setMonth] = useState(() => monthOf(todayYmd()).first);
  const [stats, setStats] = useState<{ month: string; data: MonthStats } | null>(null);
  const [now, setNow] = useState<NowStats | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);

  useFocusEffect(useCallback(() => {
    fetchNowStats().then(setNow).catch(() => setFailed(true));
  }, []));
  useFocusEffect(useCallback(() => {
    fetchMonthStats(month).then((data) => setStats({ month, data })).catch(() => setFailed(true));
  }, [month]));

  const current = monthOf(today).first;
  const monthly = tab === 'classes' || tab === 'cancels';
  const shownMonth = stats?.month === month ? stats.data : null;
  const grid = [{ gap: 14 }, wide ? [gridOf(360), { alignItems: 'start' }] : null] as object[];
  const pct = (n: number | null) => (n === null ? '—' : `${n}%`);

  function body(): ReactNode {
    if (tab === 'classes') {
      if (!shownMonth) return <Loading />;
      return (
        <>
          <Tiles items={[[String(shownMonth.classes), 'אימונים'], [pct(shownMonth.fill), 'מילוי ממוצע'], [pct(shownMonth.came), 'הגיעו']]} />
          <Card>
            {heading('מילוי לפי יום ושעה')}
            {shownMonth.slots.map((s) => <Bar key={s.label} label={s.label} share={s.percent / 100} value={`${s.percent}%`} />)}
            {shownMonth.slots.length === 0 && <Muted>עוד לא התקיימו אימונים בחודש הזה.</Muted>}
          </Card>
          <Muted>לפי אימונים שכבר התקיימו. ״הגיעו״ נספר רק באימונים שסימנת בהם נוכחות.</Muted>
        </>
      );
    }
    if (tab === 'cancels') {
      if (!shownMonth || !now) return <Loading />;
      return (
        <>
          <Tiles items={[[String(shownMonth.cancels), 'ביטולים'], [String(shownMonth.late), 'קרוב לאימון'], [String(shownMonth.noShows), 'לא הגיעו']]} />
          <Card>
            {heading('לפי מתאמנת')}
            {shownMonth.byMember.map((r) => (
              <View key={r.user_id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                {line(now.names.get(r.user_id) ?? '')}
                <Muted>{[r.cancels ? `${r.cancels} ביטולים` : '', r.noShows ? `${r.noShows} לא הגיעה` : ''].filter(Boolean).join(' · ')}</Muted>
              </View>
            ))}
            {shownMonth.byMember.length === 0 && <Muted>אין ביטולים בחודש הזה.</Muted>}
          </Card>
          <Muted>ביטולים שהמתאמנת עשתה בעצמה, בלי יציאה מרשימת המתנה. ״קרוב לאימון״ = ביום שלפני או באותו יום. ״לא הגיעה״ רק באימונים שסימנת בהם נוכחות. הפירוט נשמר 90 יום.</Muted>
        </>
      );
    }
    if (!now) return <Loading />;
    if (tab === 'app') {
      const total = now.members.length;
      const count = (test: (m: MemberOverview) => boolean) => now.members.filter(test).length;
      const bar = (label: string, part: number, whole: number) => <Bar label={label} share={whole ? part / whole : 0} value={`${part}/${whole}`} />;
      const without = now.push ? now.members.filter((m) => !now.push!.has(m.profile.id)) : [];
      return (
        <View style={grid}>
          <Card>
            {bar('נכנסו', total, total + now.invited)}
            {now.push && bar('התראות', total - without.length, total)}
            {bar('אישרו תקנון', count((m) => !!m.terms?.on), total)}
            {bar('הצהרת בריאות', count((m) => m.healthApproved === true), total)}
            <Muted>מתאמנות עם מנוי. ״נכנסו״ כולל את מי שהוזמנה ועוד לא נכנסה.</Muted>
          </Card>
          {without.length > 0 && (
            <Card>
              {heading(`בלי התראות (${without.length})`)}
              {(all ? without : without.slice(0, SHORT_LIST)).map((m) => <Person key={m.profile.id} member={m} />)}
              {without.length > SHORT_LIST && <Btn label={all ? 'הצגת פחות' : 'הצגת כולן'} variant="secondary" onPress={() => setAll(!all)} />}
            </Card>
          )}
        </View>
      );
    }
    if (tab === 'quiet') {
      return (
        <>
          <View style={grid}>
            {now.quiet.map((q) => (
              <Card key={q.member.profile.id}>
                <Person member={q.member} note={q.last ? `אימון אחרון: ${fullDate(q.last)}` : 'אין אימון ב־60 הימים האחרונים'} />
              </Card>
            ))}
          </View>
          {now.quiet.length === 0 && <Muted>כולן נרשמו בשבוע האחרון 🤍</Muted>}
          <Muted>בלי אימון ב־7 הימים האחרונים ובלי הרשמה קדימה. רק מתאמנות עם מנוי פעיל.</Muted>
        </>
      );
    }
    const { favorites, top, latest } = now.recipes;
    return (
      <View style={grid}>
        <Card>
          {heading('הכי נשמרים במועדפים')}
          {favorites.map((f) => <Bar key={f.title} label={f.title} share={f.n / favorites[0].n} value={String(f.n)} />)}
          {favorites.length === 0 && <Muted>עוד לא שמרו מתכונים.</Muted>}
        </Card>
        <Card>
          {heading('הדירוג הגבוה ביותר')}
          {top ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              {line(top.title)}
              <Muted>{`★ ${top.average.toFixed(1)} (${top.reviews})`}</Muted>
            </View>
          ) : <Muted>עוד אין דירוגים.</Muted>}
        </Card>
        <Card>
          {heading('ביקורות אחרונות')}
          {latest.map((r, i) => (
            <View key={i} style={{ gap: 2 }}>
              {line(r.body ? `״${r.body}״` : `★ ${r.rating}`)}
              <Muted>{`${r.author} · ${r.title}`}</Muted>
            </View>
          ))}
          {latest.length === 0 && <Muted>עוד אין ביקורות.</Muted>}
        </Card>
      </View>
    );
  }

  return (
    <Screen wide={wide}>
      <Title>נתוני שימוש</Title>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TABS.map(([key, label]) => <Chip key={key} label={label} selected={tab === key} onPress={() => setTab(key)} />)}
      </View>
      {monthly && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
          <IconBtn icon="chevron-forward" label="חודש קודם" onPress={() => setMonth(monthOf(addDays(month, -1)).first)} />
          <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, minWidth: 130, textAlign: 'center' }}>{`${monthName(month)} ${month.slice(0, 4)}`}</Text>
          <IconBtn icon="chevron-back" label="חודש הבא" disabled={month >= current} onPress={() => setMonth(monthOf(addDays(monthOf(month).last, 1)).first)} />
        </View>
      )}
      {failed ? <ErrorText>לא הצלחנו לטעון את הנתונים. צאי מהמסך וכנסי שוב.</ErrorText> : body()}
    </Screen>
  );
}
