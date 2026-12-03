// Building blocks of the admin's computer layout. A screen asks useWideAdmin() first: on a phone these add nothing.
import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';

import { Card, Title } from '@/components/ui';
import { webOnly } from '@/lib/theme';

const column: ViewStyle = { flexGrow: 1, flexShrink: 1, flexBasis: 360, minWidth: 0, gap: 14 };

/**
 * Two columns side by side, the first one on the right; they move under each other when there is no room.
 * When `wide` is false the two parts simply follow each other, as on the phone. `card`: each column is a card.
 */
export function Split({ wide, first, second, card }: { wide: boolean; first: ReactNode; second: ReactNode; card?: boolean }) {
  if (!wide) return <>{first}{second}</>;
  const side = (children: ReactNode) => (card ? <Card style={column}>{children}</Card> : <View style={column}>{children}</View>);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 }}>
      {side(first)}
      {side(second)}
    </View>
  );
}

/** As many equal columns as fit, each at least `min` wide (web only). */
export const gridOf = (min: number) => webOnly({ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))` });

/** A screen title with something beside it (a button, a search box). */
export function TitleRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
      <Title>{title}</Title>
      {children}
    </View>
  );
}
