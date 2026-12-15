// The computer layout of "משתתפות ונוכחות": the class heading and one table with a tab for each list.
// The same information and actions as the phone cards (admin-roster.tsx), both through useClassRoster.
import { useRouter } from 'expo-router';
import { Fragment, useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { AddParticipant } from '@/components/add-participant';
import { Badge, Btn, Card, Chip, C, ErrorText, Loading, Muted, Title } from '@/components/ui';
import { cancelGroup, joinLines, stamp, type CancelGroup, type Story } from '@/lib/booking-history';
import { classColor, classDescription, classLabel, type ClassRow } from '@/lib/classes';
import { dateTimeLabel } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import { BADGE_TONES, GLASS } from '@/lib/theme';
import { useClassRoster, type ClassRoster, type RosterRow } from '@/lib/use-class-roster';

type Tab = 'in' | 'wait' | 'cancel' | 'waitcancel' | 'expired';
type Column = { title: string; flex?: number; width?: number };

// old cancellations without detail sit with the cancelled registrations, and say so in their row
const TAB_GROUPS: Record<'cancel' | 'waitcancel' | 'expired', CancelGroup[]> = {
  cancel: ['registration', 'unknown'], waitcancel: ['waitlist'], expired: ['expired'],
};

export function ClassTable({ cls }: { cls: ClassRow }) {
  const router = useRouter();
  const r = useClassRoster(cls);
  const [tab, setTab] = useState<Tab>('in');
  const [search, setSearch] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  async function cancelClass() {
    if (!confirmCancel) { setConfirmCancel(true); return; }
    setCancelling(true);
    setCancelError(null);
    const { error } = await supabase.from('classes').update({ status: 'cancelled' }).eq('id', cls.id);
    setCancelling(false);
    if (error) { setCancelError('לא הצלחנו לבטל את האימון.'); return; }
    setConfirmCancel(false);
    router.navigate('/schedule' as never);
  }

  const inGroup = (key: 'cancel' | 'waitcancel' | 'expired') => r.cancelled.filter((x) => TAB_GROUPS[key].includes(cancelGroup(x.story)));
  const tabs: [Tab, string][] = [
    ['in', `הרשמות (${r.going.length}/${cls.capacity})`],
    ['wait', `רשימת המתנה (${r.waiting.length})`],
    ['cancel', `ביטולים (${inGroup('cancel').length})`],
    ['waitcancel', `ביטולים מהמתנה (${inGroup('waitcancel').length})`],
    ['expired', `הצעות שפגו (${inGroup('expired').length})`],
  ];
  const color = classColor(cls);

  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
        <View style={{ borderRightWidth: color ? 6 : 0, borderRightColor: color ?? undefined, paddingRight: color ? 14 : 0, flexShrink: 1 }}>
          <Title>{classLabel(cls)}</Title>
          <Muted>{dateTimeLabel(cls.starts_at)}{r.loaded ? ` · ${r.going.length} מתוך ${cls.capacity} רשומות` : ''}</Muted>
          {classDescription(cls) ? <Muted>{classDescription(cls)}</Muted> : null}
        </View>
        {cls.status !== 'cancelled' && (
          <Btn label={confirmCancel ? 'בטוחה? לחצי שוב לביטול האימון' : 'ביטול האימון'} variant="danger" busy={cancelling} onPress={cancelClass} />
        )}
      </View>
      {cancelError && <ErrorText>{cancelError}</ErrorText>}

      {!r.loaded ? <Loading /> : (
        <Card style={{ paddingTop: 8, gap: 14 }}>
          <View role="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, borderBottomWidth: 1, borderBottomColor: C.border }}>
            {tabs.map(([key, label]) => {
              const on = tab === key;
              return (
                <Pressable key={key} role="tab" aria-selected={on} onPress={() => setTab(key)}
                  style={{ minHeight: 50, paddingHorizontal: 16, justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: on ? C.primary : 'transparent' }}>
                  <Text style={{ fontSize: 15, fontWeight: on ? '700' : '400', color: on ? BADGE_TONES.brand.fg : C.textMuted }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
          {r.error && <ErrorText>{r.error}</ErrorText>}
          {r.historyFailed && <Muted>לא הצלחנו לטעון את פירוט הפעולות, ולכן חלק מהזמנים חסרים.</Muted>}

          {(tab === 'in' || tab === 'wait') && (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <TextInput value={search} accessibilityLabel="חיפוש מתאמנת להוספה לאימון" placeholder="חפשי מתאמנת להוספה לאימון" placeholderTextColor="#8C7C72"
                  onChangeText={(t) => { setSearch(t); if (t.trim() && !r.adding) { r.setAsWaitlist(tab === 'wait'); r.setAdding(true); } }}
                  style={{ ...GLASS.input, flex: 1, minWidth: 260, minHeight: 48, paddingHorizontal: 16, fontSize: 15, color: C.text, textAlign: 'right' }} />
                {!r.adding && <Btn label="+ הוספת מתאמנת לאימון" onPress={() => { r.setAsWaitlist(tab === 'wait'); r.setAdding(true); }} />}
              </View>
              {r.adding && (
                <AddParticipant search={search} r={{
                  ...r,
                  // the search box is emptied together with the card
                  closeAdd: () => { setSearch(''); r.closeAdd(); },
                  addMember: async () => { const ok = await r.addMember(); if (ok) setSearch(''); return ok; },
                }} />
              )}
            </>
          )}

          {tab === 'in' && <Going r={r} />}
          {tab === 'wait' && <Waiting r={r} />}
          {tab === 'cancel' && <Cancelled r={r} list={inGroup('cancel')} empty="אין ביטולים של הרשמה באימון הזה." joined="נרשמה ב־" entry />}
          {tab === 'waitcancel' && <Cancelled r={r} list={inGroup('waitcancel')} empty="אין ביטולים מרשימת ההמתנה." joined="הצטרפה ב־" />}
          {tab === 'expired' && <Expired r={r} list={inGroup('expired')} />}
        </Card>
      )}
    </>
  );
}

// ───── table pieces ─────
const cell = (c: Column) => (c.width ? { width: c.width } : { flex: c.flex ?? 1, minWidth: 0 });

function Table({ label, columns, children }: { label: string; columns: Column[]; children: ReactNode }) {
  return (
    <View role="table" aria-label={label}>
      <View role="row" style={{ flexDirection: 'row', gap: 10, backgroundColor: 'rgba(245,240,230,0.9)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 11 }}>
        {columns.map((c, i) => (
          <View key={i} role="columnheader" style={cell(c)}>
            <Text style={{ fontSize: 13.5, fontWeight: '600', color: C.text, textAlign: 'right' }}>{c.title}</Text>
          </View>
        ))}
      </View>
      {children}
    </View>
  );
}

function Line({ columns, cells }: { columns: Column[]; cells: ReactNode[] }) {
  return (
    <View role="row" style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
      {columns.map((c, i) => <View key={i} role="cell" style={cell(c)}>{cells[i]}</View>)}
    </View>
  );
}

const Words = ({ children, muted, warn }: { children: ReactNode; muted?: boolean; warn?: boolean }) => (
  <Text style={{ fontSize: muted || warn ? 13 : 14, color: warn ? C.warning : muted ? C.textMuted : C.text, textAlign: 'right' }}>{children}</Text>
);

function Name({ name, under }: { name: string; under?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: C.primary }}>{name.slice(0, 1)}</Text>
      </View>
      <View style={{ flexShrink: 1, alignItems: 'flex-start', gap: 2 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: C.text, textAlign: 'right' }}>{name}</Text>
        {under}
      </View>
    </View>
  );
}

/** "8 כניסות · נשארו 6", by the membership of the class's month. */
function planText(r: ClassRoster, b: RosterRow): string {
  const m = r.memberOf(b);
  if (!m?.membership) return 'אין מנוי';
  const plan = m.membership.plan === 'unlimited' ? 'ללא הגבלה' : `${m.membership.entries_per_month} כניסות · נשארו ${Math.max(0, m.entriesLeft ?? 0)}`;
  return m.membership.status === 'frozen' ? `${plan} · מוקפא` : plan;
}

const times = (r: ClassRoster, b: RosterRow) => joinLines(r.story(b), b.status).map((l) => <Words key={l} muted>{l}</Words>);

function Act({ label, onPress, danger, disabled }: { label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={{ minHeight: 40, paddingHorizontal: 6, justifyContent: 'center', opacity: disabled ? 0.4 : 1 }}>
      <Text style={{ fontSize: 14, color: danger ? C.danger : C.primaryDark }}>{label}</Text>
    </Pressable>
  );
}

function Going({ r }: { r: ClassRoster }) {
  const columns: Column[] = [{ title: 'שם', flex: 1.2 }, { title: 'זמן הרשמה', flex: 1.4 }, { title: 'מנוי', flex: 1.1 }, { title: 'נוכחות', width: 210 }, { title: '', width: 112 }];
  if (r.going.length === 0) return <Muted>עוד אין רשומות לאימון הזה.</Muted>;
  return (
    <Table label="הרשמות" columns={columns}>
      {r.going.map((b) => (
        <Fragment key={b.id}>
          <Line columns={columns} cells={[
            <Name key="n" name={r.name(b)} under={b.status === 'offered' ? <Badge label="הוצע לה מקום" tone="orange" /> : null} />,
            <View key="t" style={{ gap: 2 }}>{times(r, b)}</View>,
            <Words key="p">{planText(r, b)}</Words>,
            <View key="a" style={{ flexDirection: 'row', gap: 6 }}>
              <Chip label={b.attended === true ? '✓ הגיעה' : 'הגיעה'} selected={b.attended === true} onPress={() => r.setAttended(b, true)} />
              <Chip label={b.attended === false ? '✗ לא הגיעה' : 'לא הגיעה'} selected={b.attended === false} onPress={() => r.setAttended(b, false)} />
            </View>,
            <Act key="x" danger label="הורדה מהאימון" onPress={() => r.setCancelRow(b)} />,
          ]} />
          {r.cancelRow?.id === b.id && (
            <View style={{ backgroundColor: C.primarySoft, borderRadius: 18, padding: 14, gap: 10, marginVertical: 8 }}>
              <Text style={{ fontSize: 14, color: C.text, textAlign: 'right' }}>להוריד את {b.profiles?.first_name} מהאימון? המקום יוצע לראשונה ברשימת ההמתנה.</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Btn label="להוריד ולהחזיר כניסה" busy={r.busy} onPress={() => r.doCancel(true)} />
                <Btn label="להוריד בלי להחזיר כניסה" variant="secondary" busy={r.busy} onPress={() => r.doCancel(false)} />
                <Btn label="לא, להשאיר" variant="secondary" onPress={() => r.setCancelRow(null)} />
              </View>
            </View>
          )}
        </Fragment>
      ))}
    </Table>
  );
}

function Waiting({ r }: { r: ClassRoster }) {
  const columns: Column[] = [{ title: 'שם', flex: 1.2 }, { title: 'הצטרפה ב־', flex: 1.6 }, { title: 'מנוי', flex: 1.4 }, { title: 'מקום בתור', width: 90 }, { title: '', width: 160 }];
  if (r.waiting.length === 0) return <Muted>אין אף אחת ברשימת ההמתנה.</Muted>;
  return (
    <Table label="רשימת המתנה" columns={columns}>
      {r.waiting.map((b, i) => (
        <Fragment key={b.id}>
          <Line columns={columns} cells={[
            <Name key="n" name={r.name(b)} />,
            <View key="t" style={{ gap: 2 }}>{times(r, b)}</View>,
            <View key="p" style={{ gap: 2 }}>
              <Words>{planText(r, b)}</Words>
              {r.outOfEntries(b) && <Words warn>לא נשארו לה כניסות בחודש של האימון.</Words>}
            </View>,
            <Words key="q">{i + 1}</Words>,
            <View key="x" style={{ flexDirection: 'row', gap: 8 }}>
              <Act label="העברה לאימון" disabled={r.busy} onPress={() => r.askMoveIn(b)} />
              <Act danger label="הסרה" onPress={() => r.removeWaiting(b)} />
            </View>,
          ]} />
          {r.overRow?.id === b.id && (
            <View style={{ backgroundColor: C.primarySoft, borderRadius: 18, padding: 14, gap: 10, marginVertical: 8 }}>
              <Text style={{ fontSize: 14, color: C.text, textAlign: 'right' }}>האימון מלא. להכניס אותה בכל זאת?</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Btn label="כן, להכניס" busy={r.busy} onPress={r.moveInAnyway} />
                <Btn label="לא" variant="secondary" onPress={() => r.setOverRow(null)} />
              </View>
            </View>
          )}
        </Fragment>
      ))}
    </Table>
  );
}

type Gone = { row: RosterRow; story: Story }[];
const ENTRY = { returned: 'הוחזרה', kept: 'לא הוחזרה' } as const;
const who = (s: Story) => (s.cancel?.by === 'admin' ? 'את' : s.cancel?.from === 'offered' ? 'ויתרה על ההצעה' : 'בעצמה');

function Cancelled({ r, list, empty, joined, entry }: { r: ClassRoster; list: Gone; empty: string; joined: string; entry?: boolean }) {
  const columns: Column[] = [{ title: 'שם', flex: 1.2 }, { title: 'בוטל ב־', flex: 1 }, { title: 'על ידי', flex: 1 }, { title: joined, flex: 1 }, ...(entry ? [{ title: 'כניסה', width: 100 }] : [])];
  if (list.length === 0) return <Muted>{empty}</Muted>;
  return (
    <Table label="ביטולים" columns={columns}>
      {list.map(({ row, story: s }) => (
        <Line key={row.id} columns={columns} cells={[
          <Name key="n" name={r.name(row)} under={cancelGroup(s) === 'unknown' ? <Words muted>ביטול ישן (בלי פירוט)</Words> : null} />,
          <Words key="c">{stamp(s.cancel!.at)}</Words>,
          <Words key="w">{who(s)}</Words>,
          <Words key="j">{stamp(s.joinedAt)}</Words>,
          // what happened to the entry is only recorded when the admin did the cancelling
          <Words key="e">{s.cancel?.entry ? ENTRY[s.cancel.entry] : '—'}</Words>,
        ]} />
      ))}
    </Table>
  );
}

function Expired({ r, list }: { r: ClassRoster; list: Gone }) {
  const columns: Column[] = [{ title: 'שם', flex: 1.2 }, { title: 'פגה ב־', flex: 1 }, { title: 'סיבה', flex: 1 }, { title: 'הצטרפה ב־', flex: 1 }];
  if (list.length === 0) return <Muted>אין הצעות שפגו.</Muted>;
  return (
    <Table label="הצעות שפגו" columns={columns}>
      {list.map(({ row, story: s }) => (
        <Line key={row.id} columns={columns} cells={[
          <Name key="n" name={r.name(row)} />,
          <Words key="c">{stamp(s.cancel!.at)}</Words>,
          <Words key="w">לא אישרה בזמן</Words>,
          <Words key="j">{stamp(s.joinedAt)}</Words>,
        ]} />
      ))}
    </Table>
  );
}
