// The row on the profile screen that opens "פרטים אישיים".
import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { C, Card } from '@/components/ui';

export function PersonalRow() {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push('/personal' as never)}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 14.5, fontWeight: '600', color: C.text, textAlign: 'right' }}>פרטים אישיים</Text>
          <Text style={{ fontSize: 12.5, color: C.textMuted, textAlign: 'right' }}>תמונה, שם, טלפון ותאריך לידה</Text>
        </View>
        <Icon name="chevronLeft" color={C.textMuted} size={18} />
      </Card>
    </Pressable>
  );
}
