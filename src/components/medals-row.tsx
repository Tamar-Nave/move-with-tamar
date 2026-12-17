// The row on the profile screen that opens "המדליות שלי".
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { MedalArt } from '@/components/medal-art';
import { C, Card } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchMyMedals, medalMonth, type Medal } from '@/lib/medals';

export function MedalsRow() {
  const router = useRouter();
  const { session } = useAuth();
  const [medals, setMedals] = useState<Medal[] | null>(null);

  useFocusEffect(useCallback(() => {
    if (session) fetchMyMedals().then(setMedals);
  }, [session]));

  if (!medals) return null;
  const latest = medals[0];
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push('/medals' as never)}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>המדליות שלי</Text>
          <Text style={{ fontSize: 12.5, color: C.textMuted, textAlign: 'right' }}>
            {!latest ? 'המדליה הראשונה מחכה לך' : `${medals.length === 1 ? 'מדליה אחת' : `${medals.length} מדליות`} · ${medalMonth(latest.month)}`}
          </Text>
        </View>
        <MedalArt width={40} locked={!latest} />
        <Icon name="chevronLeft" color={C.textMuted} size={18} />
      </Card>
    </Pressable>
  );
}
