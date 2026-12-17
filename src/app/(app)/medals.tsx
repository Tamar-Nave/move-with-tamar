// "המדליות שלי": every medal she earned, newest first.
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { MedalArt } from '@/components/medal-art';
import { MedalDialog } from '@/components/medal-popup';
import { BackLink, C, Card, ErrorText, Loading, Muted, Screen, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchMyMedals, medalCount, medalMonth, type Medal } from '@/lib/medals';
import { UNLIMITED_MEDAL } from '@/lib/progress';
import { GLASS } from '@/lib/theme';

export default function MedalsScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const [medals, setMedals] = useState<Medal[] | null | undefined>(undefined);
  const [open, setOpen] = useState<Medal | null>(null);

  useFocusEffect(useCallback(() => {
    if (session) fetchMyMedals().then(setMedals);
  }, [session]));

  return (
    <Screen>
      <BackLink label="חזרה" onPress={() => router.navigate('/profile' as never)} />
      <Title>המדליות שלי</Title>
      {medals === undefined && <Loading />}
      {medals === null && <ErrorText>לא הצלחנו לטעון את המדליות. אפשר לנסות שוב בעוד רגע.</ErrorText>}
      {medals?.length === 0 && (
        <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
          <MedalArt width={130} locked />
          <Text style={{ fontSize: 19, fontWeight: '700', color: C.text, textAlign: 'center' }}>המדליה הראשונה שלך מחכה</Text>
          <Muted style={{ textAlign: 'center' }}>
            {`משלימים את היעד החודשי, והמדליה של אותו חודש נשמרת כאן.\nבמנוי כניסות: כל האימונים שבמנוי.\nללא הגבלה: ${UNLIMITED_MEDAL} אימונים.`}
          </Muted>
        </Card>
      )}
      {!!medals?.length && (
        <>
          <Muted>מדליה על כל חודש שהשלמת את היעד</Muted>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {medals.map((m) => (
              <Pressable
                key={m.month}
                accessibilityRole="button"
                accessibilityLabel={`${medalMonth(m.month)}, ${medalCount(m)}`}
                onPress={() => setOpen(m)}
                style={({ pressed }) => [GLASS.card, { width: '47%', flexGrow: 1, maxWidth: '49%', alignItems: 'center', paddingVertical: 10, gap: 2, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
                <MedalArt width={112} />
                <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>{medalMonth(m.month)}</Text>
                <Text style={{ fontSize: 12, color: C.textMuted }}>{medalCount(m)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      {open && <MedalDialog title={medalMonth(open.month)} lines={[medalCount(open)]} button="סגירה" onClose={() => setOpen(null)} />}
    </Screen>
  );
}
