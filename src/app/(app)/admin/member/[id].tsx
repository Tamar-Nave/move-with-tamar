import { useLocalSearchParams, useRouter } from 'expo-router';

import { MemberDetail } from '@/components/member-detail';
import { BackLink, Screen } from '@/components/ui';
import { useWideAdmin } from '@/lib/use-wide-admin';

export default function MemberScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id; // expo-router can hand back an array
  const router = useRouter();
  const wide = useWideAdmin();
  return (
    <Screen wide={wide}>
      <MemberDetail key={id} id={id} wide={wide} onDeleted={() => router.replace('/admin/members' as never)} before={<BackLink label="חזרה למתאמנות" onPress={() => router.back()} />} />
    </Screen>
  );
}
