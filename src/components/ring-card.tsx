// A card with text on the right and this month's kettlebell inside a tinted tile on the left
// ("המנוי שלי" on the home screen, the monthly goal on the profile).
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Kettlebell } from '@/components/kettlebell';
import { C, Card } from '@/components/ui';
import { webOnly } from '@/lib/theme';

/** The kettlebell and, under it, how many classes she attended. `goal` is only what fills it. */
export function MonthKettlebell({ attended, goal, unlimited, memoryKey }: { attended: number; goal: number; unlimited: boolean; memoryKey: string }) {
  return (
    <>
      <Kettlebell size={112} fraction={goal ? attended / goal : 0} memoryKey={memoryKey}
        label={unlimited ? `${attended} אימונים החודש` : `${attended} מתוך ${goal} אימונים החודש`} />
      <Text style={s.value}>{attended}</Text>
      <RingCaption>{unlimited ? 'אימונים החודש' : 'אימונים'}</RingCaption>
    </>
  );
}

export const RingCaption = ({ children }: { children: ReactNode }) => <Text style={s.caption}>{children}</Text>;

export function RingCard({ title, children, tile }: { title: string; children?: ReactNode; tile?: ReactNode }) {
  return (
    <Card style={s.card}>
      <View style={s.text}>
        <Text style={s.title}>{title}</Text>
        {children}
      </View>
      {tile && <View style={s.tile}>{tile}</View>}
    </Card>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 },
  text: { flex: 1, gap: 3, paddingHorizontal: 6, alignItems: 'flex-start' },
  title: { fontSize: 20, fontWeight: '600', color: C.text, textAlign: 'right' },
  tile: {
    width: '47%', minWidth: 156, maxWidth: 230, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 22,
    backgroundColor: 'rgba(237,214,191,0.55)',
    ...webOnly({ backgroundImage: 'linear-gradient(150deg, rgba(237,214,191,0.72), rgba(240,237,230,0.7))' }),
  },
  value: { fontSize: 22, fontWeight: '700', color: '#5C4A42', writingDirection: 'ltr', lineHeight: 26 },
  caption: { fontSize: 12, fontWeight: '600', color: '#5C4A42', textAlign: 'center', lineHeight: 15 },
});
