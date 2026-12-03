// Choosing a membership: 8 entries, unlimited, or another number of entries a month (for example 4 for a member who
// joined mid-month). In the database both numbered kinds are plan "monthly_8"; the number is entries_per_month.
import { View } from 'react-native';

import { NumField } from '@/components/recipe-parts';
import { Chip } from '@/components/ui';
import type { PlanChoice } from '@/lib/plans';

export function PlanPicker({ value, onChange, allowNone }: { value: PlanChoice; onChange: (v: PlanChoice) => void; allowNone?: boolean }) {
  const pick = (kind: PlanChoice['kind']) => onChange({ kind, entries: kind === 'custom' ? value.entries : null });
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {allowNone && <Chip label="בלי מנוי כרגע" selected={value.kind === 'none'} onPress={() => pick('none')} />}
        <Chip label="8 כניסות בחודש" selected={value.kind === 'monthly_8'} onPress={() => pick('monthly_8')} />
        <Chip label="ללא הגבלה" selected={value.kind === 'unlimited'} onPress={() => pick('unlimited')} />
        <Chip label="מספר כניסות אחר" selected={value.kind === 'custom'} onPress={() => pick('custom')} />
      </View>
      {value.kind === 'custom' && (
        <View style={{ width: 160, alignSelf: 'flex-start' }}>
          <NumField label="כמה כניסות בחודש" value={value.entries} onChange={(entries) => onChange({ kind: 'custom', entries })} width={160} />
        </View>
      )}
    </>
  );
}
