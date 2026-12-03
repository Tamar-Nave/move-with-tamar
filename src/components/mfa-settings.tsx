import { useEffect, useRef, useState } from 'react';
import { Platform, Text, TextInput, View } from 'react-native';

import { Badge, Btn, Card, C, ErrorText, Muted } from '@/components/ui';
import { challengeAndVerify, enrollTotp, getTotpFactor, unenrollTotp } from '@/lib/mfa';
import { GLASS } from '@/lib/theme';

/** Puts Supabase's QR exactly as given straight into the page (web only — this app has no native
 * build), instead of converting it to a data URI first. Two different conversions in a row came out
 * blank or unscannable, so this skips the conversion step entirely. */
function QrCode({ svg }: { svg: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || !ref.current) return;
    ref.current.innerHTML = svg;
  }, [svg]);
  return <View ref={ref as never} style={{ width: 260, height: 260 }} />;
}

/** Admin-only: turn TOTP (Google Authenticator / Authy / 1Password, etc.) on or off for this account.
 * Shown only in the admin's own profile — members never see this. */
export function MfaSettings() {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState<{ factorId: string; secret: string; qrCode: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmingOff, setConfirmingOff] = useState(false);

  async function refresh() {
    const factor = await getTotpFactor();
    setFactorId(factor?.id ?? null);
    setLoading(false);
  }
  useEffect(() => { refresh(); }, []);

  async function startEnroll() {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      setEnrolling(await enrollTotp());
    } catch (err) {
      setError(`לא הצלחנו להתחיל הרשמה: ${err instanceof Error ? err.message : String(err)}`);
    }
    setBusy(false);
  }

  async function confirmEnroll() {
    if (!enrolling) return;
    setBusy(true);
    setError(null);
    try {
      await challengeAndVerify(enrolling.factorId, code);
      setEnrolling(null);
      setCode('');
      setMsg('אימות דו-שלבי הופעל.');
      await refresh();
    } catch (err) {
      setError(`הקוד לא נכון, או: ${err instanceof Error ? err.message : String(err)}`);
    }
    setBusy(false);
  }

  async function remove() {
    if (!factorId) return;
    setBusy(true);
    setError(null);
    try {
      await unenrollTotp(factorId);
      setConfirmingOff(false);
      setMsg('אימות דו-שלבי בוטל.');
      await refresh();
    } catch {
      setError('לא הצלחנו לבטל. נסי שוב.');
    }
    setBusy(false);
  }

  if (loading) return null;

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontSize: 17, fontWeight: '600', color: C.text }}>אימות דו-שלבי</Text>
        {factorId && !enrolling && <Badge label="מופעל" tone="green" />}
      </View>
      <Muted>שכבת הגנה נוספת לחשבון הניהול: בכניסה תתבקשי גם קוד מאפליקציית אימות, בנוסף לסיסמה או לקוד במייל.</Muted>

      {error && <ErrorText>{error}</ErrorText>}
      {msg && <Text style={{ color: C.success, textAlign: 'right' }}>{msg}</Text>}

      {!factorId && !enrolling && <Btn label="הפעלת אימות דו-שלבי" busy={busy} onPress={startEnroll} />}

      {enrolling && (
        <View style={{ gap: 10 }}>
          <Text style={{ textAlign: 'right', color: C.text }}>
            פתחי אפליקציית אימות (Google Authenticator, NetIQ Auth, Authy, 1Password וכו׳) והוסיפי חשבון חדש — בסריקת הקוד הזה:
          </Text>
          <View style={{ alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, padding: 12 }}>
            <QrCode svg={enrolling.qrCode} />
          </View>
          <Muted>אם האפליקציה שלך לא תומכת בסריקה, או מעדיפה הזנה ידנית — זה המפתח:</Muted>
          <View style={{ backgroundColor: C.primarySoft, borderRadius: 18, padding: 14 }}>
            <Text selectable style={{ writingDirection: 'ltr', textAlign: 'center', fontSize: 16, letterSpacing: 2, color: C.text }}>
              {enrolling.secret}
            </Text>
          </View>
          <Muted>כתבי את המפתח הזה גם במקום בטוח נוסף (למשל מחברת) — אם המכשיר שלך יאבד, זו הדרך היחידה לשחזר גישה לניהול.</Muted>
          <Text style={{ textAlign: 'right', color: C.text, marginTop: 2 }}>לאחר ההוספה, הזיני כאן את הקוד בן 6 הספרות שמוצג באפליקציה:</Text>
          <TextInput
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={6}
            style={{
              ...GLASS.input, minHeight: 48,
              textAlign: 'center', fontSize: 22, letterSpacing: 6, color: C.text,
            }}
          />
          <Btn label="אישור והפעלה" busy={busy} disabled={code.trim().length < 6} onPress={confirmEnroll} />
          <Btn label="ביטול" variant="secondary" onPress={() => { setEnrolling(null); setCode(''); setError(null); }} />
        </View>
      )}

      {factorId && !enrolling && !confirmingOff && (
        <Btn label="כיבוי אימות דו-שלבי" variant="secondary" onPress={() => { setError(null); setMsg(null); setConfirmingOff(true); }} />
      )}

      {/* the database gives admin rights only after the code (migration 030), so turning this off is never one tap */}
      {factorId && !enrolling && confirmingOff && (
        <>
          <View style={{ backgroundColor: '#F5E7CF', borderRadius: 18, padding: 14 }}>
            <Text style={{ fontSize: 14, fontWeight: '700', lineHeight: 22, color: C.warning, textAlign: 'right' }}>
              בלי אימות לא יהיו לך הרשאות ניהול. לכבות?
            </Text>
          </View>
          <Btn label="ביטול" disabled={busy} onPress={() => setConfirmingOff(false)} />
          <Btn label="כן, לכבות" variant="danger" busy={busy} onPress={remove} />
        </>
      )}
    </Card>
  );
}
