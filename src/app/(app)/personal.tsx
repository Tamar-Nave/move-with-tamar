// "פרטים אישיים": a member (or the owner) sees and updates her photo, name, phone and date of birth. Reached from the profile.
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { Field } from '@/components/field';
import { ImagePicker } from '@/components/image-picker';
import { BackLink, Btn, C, Card, ErrorText, Muted, Screen, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { birthInputOf, formatBirthInput, parseBirthInput } from '@/lib/birth';
import { deleteAvatarFile, uploadAvatar } from '@/lib/profile';
import { supabase } from '@/lib/supabase';

const PHONE_OK = /^[0-9+() -]{0,20}$/;

export default function PersonalScreen() {
  const router = useRouter();
  const { profile, session, refreshProfile } = useAuth();
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [phone, setPhone] = useState('');
  const [birth, setBirth] = useState('');
  const [saved, setSaved] = useState({ first: '', last: '', phone: '', birth: '' }); // what the database holds now
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!profile || !session) return;
    let gone = false;
    supabase.from('member_private').select('birth_date').eq('user_id', session.user.id).maybeSingle().then(({ data }) => {
      if (gone) return;
      const born = birthInputOf((data as { birth_date: string | null } | null)?.birth_date);
      const now = { first: profile.first_name, last: profile.last_name ?? '', phone: profile.phone ?? '', birth: born };
      setFirst(now.first); setLast(now.last); setPhone(now.phone); setBirth(now.birth); setSaved(now);
      setAvatarUrl(profile.avatar_url ?? null);
      setLoaded(true);
    });
    return () => { gone = true; };
  }, [profile, session]);

  // Saves on its own, right away, like the photo always did.
  async function pickAvatar(file: File) {
    if (!session) return;
    setUploading(true);
    setMsg(null);
    try {
      const url = await uploadAvatar(file, session.user.id);
      const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', session.user.id);
      if (error) throw error;
      setAvatarUrl(url);
      await refreshProfile();
      setMsg({ ok: true, text: 'התמונה נשמרה.' });
    } catch {
      setMsg({ ok: false, text: 'לא הצלחנו לשמור את התמונה. נסי תמונה אחרת.' });
    }
    setUploading(false);
  }

  async function removeAvatar() {
    setAvatarUrl(null);
    if (!session) return;
    setMsg(null);
    await supabase.from('profiles').update({ avatar_url: null }).eq('id', session.user.id);
    const deleted = await deleteAvatarFile(session.user.id);
    if (!deleted) setMsg({ ok: false, text: 'התמונה הוסרה מהפרופיל, אבל הקובץ לא נמחק. אפשר לפנות לתמר.' });
    await refreshProfile();
  }

  const birthDate = parseBirthInput(birth);
  const problem = !first.trim() ? 'צריך שם פרטי.' : !PHONE_OK.test(phone) ? 'בטלפון רק ספרות, רווחים ו־+ - ( ).' : birthDate === null ? 'תאריך הלידה לא תקין. למשל 17/01/2003.' : null;
  const changed = first.trim() !== saved.first || last.trim() !== saved.last || phone.trim() !== saved.phone || birth !== saved.birth;

  async function save() {
    if (problem) return;
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.rpc('update_my_details', { p_first: first.trim(), p_last: last.trim() || null, p_phone: phone.trim() || null, p_birth: birthDate || null });
    setBusy(false);
    if (error) { setMsg({ ok: false, text: 'לא הצלחנו לשמור. נסי שוב.' }); return; }
    setSaved({ first: first.trim(), last: last.trim(), phone: phone.trim(), birth });
    await refreshProfile();
    setMsg({ ok: true, text: 'הפרטים נשמרו.' });
  }

  return (
    <Screen>
      <BackLink label="חזרה לפרופיל" onPress={() => router.navigate('/profile')} />
      <Title>פרטים אישיים</Title>

      <Card style={{ gap: 10 }}>
        <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>תמונה</Text>
        <ImagePicker imageUrl={avatarUrl} busy={uploading} onPick={pickAvatar} onRemove={removeAvatar} />
      </Card>

      <Card style={{ gap: 10 }}>
        <Field label="שם פרטי" value={first} onChangeText={setFirst} maxLength={40} />
        <Field label="שם משפחה (אופציונלי)" value={last} onChangeText={setLast} maxLength={40} />
        <Field label="טלפון" ltr value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={20} placeholder="050-1234567" />
        <Field label="תאריך לידה" ltr value={birth} onChangeText={(t) => setBirth(formatBirthInput(t))} placeholder="17/01/2003" />
        {!profile?.is_admin && <Muted>אם תשני את תאריך הלידה, תמר תראה שעודכן.</Muted>}
        <Muted>האימייל שלך ({profile?.email}) הוא כתובת הכניסה, ולכן אי אפשר לשנות אותו כאן.</Muted>
        {loaded && problem && changed && <ErrorText>{problem}</ErrorText>}
        {msg && (msg.ok ? <Text style={{ color: C.success, textAlign: 'right' }}>{msg.text}</Text> : <ErrorText>{msg.text}</ErrorText>)}
        <Btn label="שמירה" busy={busy} disabled={!loaded || !changed || !!problem} onPress={save} />
      </Card>
    </Screen>
  );
}
