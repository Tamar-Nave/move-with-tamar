// The owner edits the terms and the privacy policy. A small fix keeps what members approved; a change that needs
// approval again starts a new version, and every member sees the approval screen on her next visit.
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Field } from '@/components/field';
import { LinkBtn } from '@/components/recipe-parts';
import { BackLink, Btn, C, Card, Disclosure, ErrorText, Loading, Muted, Screen, Title } from '@/components/ui';
import { PRIVACY_TITLE, TERMS_TITLE, type LegalSection } from '@/lib/legal';
import { fetchLegalDocs, saveLegalDocs } from '@/lib/legal-docs';

type Sections = LegalSection[];
const copy = (s: Sections): Sections => s.map((x) => ({ title: x.title, items: [...x.items] }));

/** Drops empty lines; null if a section has no title or no line at all. */
function cleaned(s: Sections): Sections | null {
  const out = s.map((x) => ({ title: x.title.trim(), items: x.items.map((i) => i.trim()).filter(Boolean) }));
  return out.length > 0 && out.every((x) => x.title && x.items.length > 0) ? out : null;
}

function Editor({ name, value, onChange }: { name: string; value: Sections; onChange: (next: Sections) => void }) {
  const set = (si: number, section: LegalSection) => onChange(value.map((x, i) => (i === si ? section : x)));
  const move = (si: number, by: -1 | 1) => {
    const next = [...value];
    [next[si], next[si + by]] = [next[si + by], next[si]];
    onChange(next);
  };
  return (
    <View style={{ gap: 12 }}>
      {value.map((section, si) => (
        <Card key={si} style={{ gap: 8, padding: 14 }}>
          {value.length > 1 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {si > 0 && <LinkBtn label="▲ למעלה" onPress={() => move(si, -1)} />}
              {si < value.length - 1 && <LinkBtn label="▼ למטה" onPress={() => move(si, 1)} />}
            </View>
          )}
          <Field label={`${name} · סעיף ${si + 1} · כותרת`} value={section.title} maxLength={120} onChangeText={(t) => set(si, { ...section, title: t })} />
          {section.items.map((item, ii) => (
            <View key={ii} style={{ gap: 2 }}>
              <Field label={`${name} · סעיף ${si + 1} · שורה ${ii + 1}`} value={item} multiline maxLength={2000}
                style={{ minHeight: 70, paddingVertical: 10, textAlignVertical: 'top' }}
                onChangeText={(t) => set(si, { ...section, items: section.items.map((x, i) => (i === ii ? t : x)) })} />
              <View style={{ flexDirection: 'row' }}>
                <LinkBtn label="מחיקת השורה" danger onPress={() => set(si, { ...section, items: section.items.filter((_, i) => i !== ii) })} />
              </View>
            </View>
          ))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <LinkBtn label="+ שורה" onPress={() => set(si, { ...section, items: [...section.items, ''] })} />
            <LinkBtn label="מחיקת הסעיף" danger onPress={() => onChange(value.filter((_, i) => i !== si))} />
          </View>
        </Card>
      ))}
      <Btn label="+ סעיף חדש" variant="secondary" onPress={() => onChange([...value, { title: '', items: [''] }])} />
    </View>
  );
}

export default function LegalEditScreen() {
  const router = useRouter();
  const [version, setVersion] = useState<number | null>(null);
  const [terms, setTerms] = useState<Sections>([]);
  const [privacy, setPrivacy] = useState<Sections>([]);
  const [original, setOriginal] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    const d = await fetchLegalDocs();
    setVersion(d.version); setTerms(copy(d.terms)); setPrivacy(copy(d.privacy));
    setOriginal(JSON.stringify([d.terms, d.privacy]));
  };
  useEffect(() => { load(); }, []);

  const dirty = version !== null && JSON.stringify([terms, privacy]) !== original;

  async function save(newVersion: boolean) {
    setMsg(null);
    const t = cleaned(terms), p = cleaned(privacy);
    if (!t || !p) { setMsg({ ok: false, text: 'בכל סעיף צריכה להיות כותרת ולפחות שורה אחת. אפשר למחוק סעיף שלא צריך.' }); return; }
    if (newVersion && !confirming) { setConfirming(true); return; }
    setBusy(true);
    const saved = await saveLegalDocs(t, p, newVersion);
    setBusy(false);
    setConfirming(false);
    if (saved === null) { setMsg({ ok: false, text: 'לא הצלחנו לשמור. בדקי את החיבור ונסי שוב. אם זה חוזר, ייתכן שצריך להריץ את מיגרציה 034.' }); return; }
    await load();
    setMsg({ ok: true, text: newVersion ? `נשמר כגרסה ${saved}. כל מתאמנת תראה את מסך האישור בכניסה הבאה.` : `נשמר. הנוסח של גרסה ${saved} עודכן, ובלי אישור מחדש.` });
  }

  return (
    <Screen>
      <BackLink label="חזרה לניהול" onPress={() => router.navigate('/admin')} />
      <Title>עריכת תקנון ונוהל פרטיות</Title>
      {version === null ? <Loading /> : (
        <>
          <Muted>הנוסח שבתוקף: גרסה {version}. כדי לערוך פותחים את התקנון או את הנוהל.</Muted>
          <Muted>במקום {'{contact}'} מופיעים הטלפון והמייל שלך. אם תמחקי את זה, הם לא יופיעו.</Muted>

          <Disclosure title={TERMS_TITLE} summary="לחיצה לעריכה"><Editor name="תקנון" value={terms} onChange={setTerms} /></Disclosure>
          <Disclosure title={PRIVACY_TITLE} summary="לחיצה לעריכה"><Editor name="נוהל" value={privacy} onChange={setPrivacy} /></Disclosure>

          <Card style={{ gap: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>שמירה</Text>
            <Muted><Text style={{ fontWeight: '700' }}>תיקון קטן</Text> (למשל טעות הקלדה): הנוסח מתעדכן מיד ובלי אישור מחדש.</Muted>
            <Muted><Text style={{ fontWeight: '700' }}>שינוי שדורש אישור מחדש:</Text> כל מתאמנת תראה שוב את מסך האישור בכניסה הבאה. לא כדאי לבחור בזה בשעות שלפני פתיחת הרשמה.</Muted>
            {msg && (msg.ok ? <Text style={{ color: C.success, textAlign: 'right' }}>{msg.text}</Text> : <ErrorText>{msg.text}</ErrorText>)}
            <Btn label="שמירה: תיקון קטן (בלי אישור מחדש)" busy={busy} disabled={!dirty} onPress={() => save(false)} />
            <Btn label={confirming ? 'בטוחה? לחצי שוב: כולן יאשרו מחדש' : 'שמירה: שינוי שדורש אישור מחדש'} variant={confirming ? 'danger' : 'secondary'} busy={busy} disabled={!dirty} onPress={() => save(true)} />
            {confirming && <LinkBtn label="ביטול" onPress={() => setConfirming(false)} />}
          </Card>
        </>
      )}
    </Screen>
  );
}
