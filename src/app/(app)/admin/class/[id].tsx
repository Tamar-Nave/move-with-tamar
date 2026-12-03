import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AdminRoster } from '@/components/admin-roster';
import { ClassTable } from '@/components/class-table';
import { BackLink, Loading, Muted, Screen, Title } from '@/components/ui';
import { CLASS_SELECT, classColor, classDescription, classLabel, type ClassRow } from '@/lib/classes';
import { dateTimeLabel } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import { useWideAdmin } from '@/lib/use-wide-admin';

export default function AdminClassScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const wide = useWideAdmin();
  const [cls, setCls] = useState<ClassRow | null>(null);

  useEffect(() => {
    supabase.from('classes').select(CLASS_SELECT).eq('id', id).single().then(({ data }) => setCls((data as ClassRow | null) ?? null));
  }, [id]);

  if (!cls) return <Screen wide={wide}><Loading /></Screen>;
  // This screen is reached from the class page in the schedule tab, so "back" returns there (it lives in the admin tab, whose own history only has the admin menu).
  const back = <BackLink label="חזרה לאימון" onPress={() => router.navigate(`/schedule/${id}` as never)} />;
  if (wide) {
    return (
      <Screen wide>
        {back}
        {/* the key starts the table fresh when another class is opened */}
        <ClassTable key={cls.id} cls={cls} />
      </Screen>
    );
  }
  return (
    <Screen>
      {back}
      <View style={{ borderRightWidth: classColor(cls) ? 6 : 0, borderRightColor: classColor(cls) ?? undefined, paddingRight: classColor(cls) ? 12 : 0 }}>
        <Title>{classLabel(cls)}</Title>
        <Muted>{dateTimeLabel(cls.starts_at)}</Muted>
        {classDescription(cls) ? <Muted>{classDescription(cls)}</Muted> : null}
      </View>
      <AdminRoster cls={cls} />
    </Screen>
  );
}
