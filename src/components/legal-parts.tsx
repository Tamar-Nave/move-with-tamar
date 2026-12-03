// The terms and the privacy policy: reading them (always available) and approving them (members only).
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Btn, C, Card, Disclosure, ErrorText, Muted, Screen, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { acceptTerms, fetchMyAcceptance, needsAcceptance } from '@/lib/consent';
import { fullDate, ymdOf } from '@/lib/dates';
import { NO_CONTACT, PRIVACY_TITLE, TERMS_TITLE, type LegalSection } from '@/lib/legal';
import { DEFAULT_DOCS, fetchLegalDocs, type LegalDocs } from '@/lib/legal-docs';
import { supabase } from '@/lib/supabase';

function Sections({ sections, contact }: { sections: LegalSection[]; contact?: string }) {
  return (
    <View style={{ gap: 14 }}>
      {sections.map((s) => (
        <View key={s.title} style={{ gap: 6 }}>
          <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: '700', color: C.text, textAlign: 'right' }}>{s.title}</Text>
          {s.items.map((item) => (
            <View key={item} style={{ flexDirection: 'row', gap: 8 }}>
              <Text style={{ fontSize: 14, lineHeight: 22, color: C.textMuted }}>•</Text>
              <Text style={{ flex: 1, fontSize: 14, lineHeight: 22, color: C.text, textAlign: 'right' }}>{item.replace('{contact}', contact || NO_CONTACT)}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** The texts in force (the owner's latest, or the app's own), and the owner's phone and email for the privacy text. */
export function useLegalDocs(): { docs: LegalDocs; contact: string } {
  const [docs, setDocs] = useState<LegalDocs>(DEFAULT_DOCS);
  const [contact, setContact] = useState('');
  useEffect(() => {
    let gone = false;
    fetchLegalDocs().then((d) => { if (!gone) setDocs(d); });
    supabase.rpc('studio_contact').then(({ data }) => { if (!gone) setContact(typeof data === 'string' ? data : ''); });
    return () => { gone = true; };
  }, []);
  return { docs, contact };
}

export function LegalTexts() {
  const { docs, contact } = useLegalDocs();
  return (
    <>
      <Disclosure title={TERMS_TITLE} summary="לחיצה לקריאה"><Sections sections={docs.terms} contact={contact} /></Disclosure>
      <Disclosure title={PRIVACY_TITLE} summary="לחיצה לקריאה"><Sections sections={docs.privacy} contact={contact} /></Disclosure>
    </>
  );
}

function ConsentScreen({ userId, version, onDone }: { userId: string; version: number; onDone: () => void }) {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function approve() {
    setBusy(true);
    setError(false);
    const ok = await acceptTerms(userId, version);
    setBusy(false);
    if (ok) onDone();
    else setError(true);
  }

  return (
    <Screen>
      <Title>לפני שממשיכים</Title>
      <Muted>צריך לקרוא ולאשר פעם אחת.</Muted>
      <LegalTexts />
      <Pressable accessibilityRole="checkbox" aria-checked={checked} onPress={() => setChecked(!checked)}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: C.primary, backgroundColor: checked ? C.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            {checked && <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700', lineHeight: 20 }}>✓</Text>}
          </View>
          <Text style={{ flex: 1, fontSize: 15, lineHeight: 23, color: C.text, textAlign: 'right' }}>קראתי ואני מאשרת את התקנון ואת נוהל הפרטיות</Text>
        </Card>
      </Pressable>
      {error && <ErrorText>לא הצלחנו לשמור את האישור. בדקי את החיבור ונסי שוב.</ErrorText>}
      <Btn label="אישור וכניסה" busy={busy} disabled={!checked} onPress={approve} />
    </Screen>
  );
}

/**
 * A member who hasn't approved the texts now in force sees the approval screen over the app. `children` (other
 * pop-ups) wait until that is settled. The studio owner never sees it.
 */
export function ConsentGate({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const isAdmin = !!profile?.is_admin;
  const isMember = !!profile && !isAdmin;
  const [answer, setAnswer] = useState<{ userId: string; needed: boolean; version: number } | null>(null);

  useEffect(() => {
    if (!userId || !isMember) return;
    let gone = false;
    needsAcceptance(userId).then((a) => { if (!gone) setAnswer({ userId, ...a }); });
    return () => { gone = true; };
  }, [userId, isMember]);

  if (isAdmin) return <>{children}</>;
  if (!userId || !isMember || answer?.userId !== userId) return null;
  if (!answer.needed) return <>{children}</>;
  return (
    <Modal visible animationType="fade" onRequestClose={() => {}}>
      <ConsentScreen userId={userId} version={answer.version} onDone={() => setAnswer({ ...answer, needed: false })} />
    </Modal>
  );
}

/** The permanent row on the profile screen. */
export function LegalRow() {
  const router = useRouter();
  const { session, profile } = useAuth();
  const [approved, setApproved] = useState<string | null>(null);
  const userId = session?.user.id;
  const isMember = !!profile && !profile.is_admin;

  useFocusEffect(useCallback(() => {
    if (userId && isMember) fetchLegalDocs().then((d) => fetchMyAcceptance(userId, d.version)).then((at) => setApproved(at ?? null));
  }, [userId, isMember]));

  return (
    <Pressable accessibilityRole="link" onPress={() => router.push('/legal' as never)}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 14.5, fontWeight: '600', color: C.text, textAlign: 'right' }}>תקנון ונוהל פרטיות</Text>
          <Text style={{ fontSize: 12.5, color: C.textMuted, textAlign: 'right' }}>
            {isMember && approved ? `אישרת ב־${fullDate(ymdOf(new Date(approved)))}` : 'לקריאה'}
          </Text>
        </View>
        <Icon name="chevronLeft" color={C.textMuted} size={18} />
      </Card>
    </Pressable>
  );
}
