import { Platform, Text } from 'react-native';

import { HealthRow } from '@/components/health';
import { LegalRow } from '@/components/legal-parts';
import { MedalsRow } from '@/components/medals-row';
import { PersonalRow } from '@/components/personal-row';
import { ProfileSummary } from '@/components/profile-summary';
import { InstallPrompt } from '@/components/install-prompt';
import { MfaSettings } from '@/components/mfa-settings';
import { NotificationSettings } from '@/components/notification-settings';
import { Btn, C, Muted, Screen } from '@/components/ui';
import { Split } from '@/components/wide-layout';
import { useAuth } from '@/lib/auth';
import { useWideAdmin } from '@/lib/use-wide-admin';

export default function ProfileScreen() {
  const { profile, signOut } = useAuth();
  const wide = useWideAdmin();

  return (
    <Screen wide={wide}>
      <Split wide={wide} first={<>
      <ProfileSummary />
      {profile && <MedalsRow />}
      <Text style={{ fontSize: 14, color: C.textMuted, textAlign: 'right', writingDirection: 'ltr' }}>{profile?.email}</Text>

      {profile && !profile.is_admin && <HealthRow />}

      <LegalRow />

      {/* photo, name, phone and date of birth: the member sees and updates them there */}
      <PersonalRow />

      </>} second={<>
      <InstallPrompt />

      <NotificationSettings />

      {profile?.is_admin && <MfaSettings />}

      {Platform.OS === 'web' && (
        <>
          <Btn label="רענון האפליקציה" variant="secondary" onPress={() => window.location.reload()} />
          <Muted>טוען מחדש את האפליקציה עם כל העדכונים האחרונים.</Muted>
        </>
      )}
      <Btn label="התנתקות" variant="secondary" onPress={signOut} />
      </>} />
    </Screen>
  );
}
