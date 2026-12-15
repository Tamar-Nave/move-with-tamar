// The message a member sees about her own payment, on the home screen and on a class page.
import { Text, View } from 'react-native';

import { type PaymentStatus } from '@/lib/payments';

const TONES = {
  warning: { bg: '#FBF0DA', edge: '#F0DDB4', ink: '#6B4715' },
  held: { bg: '#F8E4D9', edge: '#EFC9B5', ink: '#7C3A20' },
} as const;

export function PaymentNotice({ status }: { status: PaymentStatus }) {
  const tone = TONES[status.state];
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: tone.bg, borderColor: tone.edge, borderWidth: 1, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 14, gap: 3 }}>
      <Text style={{ fontSize: 16, fontWeight: '600', color: tone.ink, textAlign: 'right' }}>{status.title}</Text>
      <Text style={{ fontSize: 14, lineHeight: 22, color: tone.ink, textAlign: 'right' }}>{status.body}</Text>
    </View>
  );
}
