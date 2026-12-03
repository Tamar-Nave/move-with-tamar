// Reading the terms and the privacy policy, at any time. Reached from the profile.
import { useRouter } from 'expo-router';

import { LegalTexts } from '@/components/legal-parts';
import { BackLink, Screen, Title } from '@/components/ui';

export default function LegalScreen() {
  const router = useRouter();
  return (
    <Screen>
      <BackLink label="חזרה לפרופיל" onPress={() => router.navigate('/profile')} />
      <Title>תקנון ונוהל פרטיות</Title>
      <LegalTexts />
    </Screen>
  );
}
