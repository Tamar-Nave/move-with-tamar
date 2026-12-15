import { Pressable, Text, View } from 'react-native';

import { AddParticipant } from '@/components/add-participant';
import { Badge, Btn, Card, Chip, C, ErrorText, Loading, Muted } from '@/components/ui';
import { cancelGroup, cancelWho, joinLines, stamp, type CancelGroup } from '@/lib/booking-history';
import type { ClassRow } from '@/lib/classes';
import { useClassRoster, type RosterRow } from '@/lib/use-class-roster';

const CANCEL_GROUPS: { group: CancelGroup; label: string }[] = [
  { group: 'registration', label: 'ביטלו הרשמה' },
  { group: 'waitlist', label: 'ביטלו מרשימת ההמתנה' },
  { group: 'expired', label: 'הצעות שפגו' },
  { group: 'unknown', label: 'ביטולים ישנים (בלי פירוט)' },
];

/** Tamar's tools for one class: add/remove participants, manage the waitlist, mark attendance. */
export function AdminRoster({ cls, onChange }: { cls: ClassRow; onChange?: () => void }) {
  const r = useClassRoster(cls, onChange);
  const { going, waiting, cancelled, name, busy, cancelRow, setCancelRow, doCancel, setAttended } = r;
  const times = (b: RosterRow) => joinLines(r.story(b), b.status).map((l) => <Text key={l} style={{ fontSize: 13, color: C.textMuted, textAlign: 'right' }}>{l}</Text>);

  if (!r.loaded) return <Loading />;

  return (
    <View style={{ gap: 14 }}>
      <Muted>{going.length} מתוך {cls.capacity} רשומות{waiting.length ? ` · ${waiting.length} ברשימת המתנה` : ''}</Muted>
      {r.error && <ErrorText>{r.error}</ErrorText>}
      {r.historyFailed && <Muted>לא הצלחנו לטעון את פירוט הפעולות, ולכן חלק מהזמנים חסרים.</Muted>}

      {!r.adding ? (
        <Btn label="+ הוספת מתאמנת לאימון" variant="secondary" onPress={() => r.setAdding(true)} />
      ) : (
        <AddParticipant r={r} />
      )}

      <Text style={{ fontSize: 18, fontWeight: '600', color: C.text, textAlign: 'right' }}>רשומות</Text>
      {going.length === 0 && <Muted>עוד אין רשומות לאימון הזה.</Muted>}
      {going.map((b) => (
        <Card key={b.id} style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: C.text }}>{name(b)}</Text>
            {b.status === 'offered' && <Badge label="הוצע לה מקום" tone="orange" />}
          </View>
          <View style={{ gap: 2 }}>{times(b)}</View>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Chip label={b.attended === true ? '✓ הגיעה' : 'הגיעה'} selected={b.attended === true} onPress={() => setAttended(b, true)} />
            <Chip label={b.attended === false ? '✗ לא הגיעה' : 'לא הגיעה'} selected={b.attended === false} onPress={() => setAttended(b, false)} />
            <Pressable accessibilityRole="button" onPress={() => setCancelRow(b)} style={{ minHeight: 40, paddingHorizontal: 14, justifyContent: 'center' }}>
              <Text style={{ color: C.danger, fontSize: 15 }}>הורדה מהאימון</Text>
            </Pressable>
          </View>
          {cancelRow?.id === b.id && (
            <View style={{ backgroundColor: C.primarySoft, borderRadius: 18, padding: 14, gap: 8 }}>
              <Text style={{ fontSize: 14, color: C.text, textAlign: 'right' }}>להוריד את {b.profiles?.first_name} מהאימון? המקום יוצע לראשונה ברשימת ההמתנה.</Text>
              <Btn label="להוריד ולהחזיר כניסה" busy={busy} onPress={() => doCancel(true)} />
              <Btn label="להוריד בלי להחזיר כניסה" variant="secondary" busy={busy} onPress={() => doCancel(false)} />
              <Btn label="לא, להשאיר" variant="secondary" onPress={() => setCancelRow(null)} />
            </View>
          )}
        </Card>
      ))}

      <Text style={{ fontSize: 18, fontWeight: '600', color: C.text, textAlign: 'right' }}>רשימת המתנה</Text>
      {waiting.length === 0 && <Muted>אין אף אחת ברשימת ההמתנה.</Muted>}
      {waiting.map((b, i) => (
        <Card key={b.id} style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 16, color: C.text, textAlign: 'right' }}>{i + 1}. {name(b)}</Text>
              {times(b)}
              {r.outOfEntries(b) && (
                <Text style={{ fontSize: 13, color: C.warning, textAlign: 'right' }}>לא נשארו לה כניסות בחודש של האימון.</Text>
              )}
            </View>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => r.askMoveIn(b)}
                style={{ minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' }}>
                <Text style={{ color: C.primaryDark, fontSize: 15 }}>העברה לאימון</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => r.removeWaiting(b)} style={{ minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' }}>
                <Text style={{ color: C.danger, fontSize: 15 }}>הסרה</Text>
              </Pressable>
            </View>
          </View>
          {r.overRow?.id === b.id && (
            <View style={{ backgroundColor: C.primarySoft, borderRadius: 18, padding: 14, gap: 8 }}>
              <Text style={{ fontSize: 14, color: C.text, textAlign: 'right' }}>האימון מלא. להכניס אותה בכל זאת?</Text>
              <Btn label="כן, להכניס" busy={busy} onPress={r.moveInAnyway} />
              <Btn label="לא" variant="secondary" onPress={() => r.setOverRow(null)} />
            </View>
          )}
        </Card>
      ))}

      <Card>
        <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>ביטולים ({cancelled.length})</Text>
        {cancelled.length === 0 && <Muted>אין ביטולים באימון הזה.</Muted>}
        {CANCEL_GROUPS.map(({ group, label }) => {
          const list = cancelled.filter((x) => cancelGroup(x.story) === group);
          if (list.length === 0) return null;
          return (
            <View key={group} style={{ gap: 8 }}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: C.primaryDark, textAlign: 'right' }}>{label} ({list.length})</Text>
              {list.map(({ row, story: s }) => (
                <View key={row.id} style={{ borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8, gap: 2 }}>
                  <Text style={{ fontSize: 14, color: C.text, textAlign: 'right' }}>
                    <Text style={{ fontWeight: '700' }}>{name(row)}</Text> · {cancelWho(s)}
                  </Text>
                  <Text style={{ fontSize: 13, color: C.textMuted, textAlign: 'right' }}>
                    {s.joinedAs === 'waitlist' ? 'הצטרפה ב־' : 'נרשמה ב־'}{stamp(s.joinedAt)}
                  </Text>
                </View>
              ))}
            </View>
          );
        })}
      </Card>
    </View>
  );
}
