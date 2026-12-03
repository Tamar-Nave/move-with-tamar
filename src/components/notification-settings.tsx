import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Badge, Btn, Card, C, ErrorText, Muted } from '@/components/ui';
import { disablePush, enablePush, getPushState, isInstalledIos, sendTestNotification, type PushState } from '@/lib/push';

/** Turn push notifications on or off for this device. */
export function NotificationSettings() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testSent, setTestSent] = useState(false);
  const [notAllowed, setNotAllowed] = useState(false); // the question was closed without an answer

  useEffect(() => {
    const check = () => { getPushState().then(setState).catch(() => setState('unsupported')); };
    check();
    // after allowing it in the phone's settings and coming back, the screen updates by itself
    if (typeof document === 'undefined') return;
    const back = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);

  async function run(fn: () => Promise<PushState>, enabling = false) {
    setBusy(true);
    setError(null);
    setNotAllowed(false);
    try {
      const next = await fn();
      setState(next);
      setNotAllowed(enabling && next === 'off');
    } catch { setError('לא הצלחנו להפעיל התראות. נסי שוב.'); }
    setBusy(false);
  }

  async function test() {
    setTestSent(false);
    const { error: err } = await sendTestNotification();
    if (err) setError('לא הצלחנו לשלוח התראת ניסיון.'); else setTestSent(true);
  }

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontSize: 17, fontWeight: '600', color: C.text }}>התראות</Text>
        {state === 'on' && <Badge label="מופעלות" tone="green" />}
      </View>
      <Muted>תזכורת לפני אימון, הודעות מתמר, ועדכון כשמתפנה לך מקום ברשימת המתנה.</Muted>

      {state === 'ios-install' && (
        <View style={{ backgroundColor: C.primarySoft, borderRadius: 18, padding: 14, gap: 6 }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: C.text, textAlign: 'right' }}>באייפון צריך קודם להוסיף את האפליקציה למסך הבית</Text>
          <Text style={{ fontSize: 14, color: C.text, textAlign: 'right', lineHeight: 21 }}>
            1. פותחים את האתר ב־Safari.{'\n'}
            2. לוחצים על כפתור השיתוף (ריבוע עם חץ למעלה).{'\n'}
            3. בוחרים "הוספה למסך הבית" ולוחצים "הוספה".{'\n'}
            4. סוגרים את הדפדפן, פותחים את האפליקציה מהאייקון החדש שבמסך הבית ומתחברים.{'\n'}
            5. שם, בפרופיל, לוחצים "הפעלת התראות".
          </Text>
        </View>
      )}
      {state === 'unsupported' && <Muted>הדפדפן הזה לא תומך בהתראות. אפשר לנסות ב־Chrome או ב־Safari.</Muted>}
      {state === 'denied' && (
        <Muted>{isInstalledIos()
          ? 'ההתראות חסומות. כדי להפעיל: הגדרות הטלפון ← עדכונים (התראות) ← Move with Tamar ← לאפשר, ואז חוזרים לכאן.'
          : 'ההתראות חסומות. כדי להפעיל: לאפשר התראות לאתר בהגדרות הדפדפן, ולבדוק בהגדרות הטלפון שלדפדפן מותר לשלוח התראות.'}</Muted>
      )}
      {notAllowed && state === 'off' && <Muted>ההתראות לא אושרו. לוחצים שוב על "הפעלת התראות" ובוחרים "אפשר".</Muted>}

      {error && <ErrorText>{error}</ErrorText>}
      {state === 'off' && <Btn label="הפעלת התראות" busy={busy} onPress={() => run(enablePush, true)} />}
      {state === 'on' && (
        <>
          <Btn label="שליחת התראת ניסיון" variant="secondary" onPress={test} />
          {testSent && <Muted>נשלחה. היא אמורה להגיע תוך דקה. לא הגיעה? לבדוק בהגדרות הטלפון שמותר ל־Move with Tamar ולדפדפן לשלוח התראות.</Muted>}
          <Btn label="כיבוי התראות במכשיר הזה" variant="secondary" busy={busy} onPress={() => run(disablePush)} />
        </>
      )}
    </Card>
  );
}
