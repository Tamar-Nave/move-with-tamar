// The big medal on a dimmed screen: once when a medal is earned, and again when she taps one in her gallery.
import { usePathname } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Modal, ScrollView, Text, View } from 'react-native';

import { MedalArt } from '@/components/medal-art';
import { Btn, C } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { todayYmd } from '@/lib/dates';
import { fetchMyMedals, markMedalsSeen, medalCount, medalMonth, type Medal } from '@/lib/medals';
import { webOnly } from '@/lib/theme';

export function MedalDialog({ title, lines, button, onClose }: { title: string; lines: string[]; button: string; onClose: () => void }) {
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <ScrollView
        style={{ backgroundColor: 'rgba(44,30,24,0.68)' }}
        contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <View
          style={{ width: '100%', maxWidth: 360, borderRadius: 34, padding: 22, paddingTop: 14, gap: 10, alignItems: 'center', backgroundColor: '#FBF8F0', ...webOnly({ backgroundImage: 'linear-gradient(170deg, #FFFCF5, #F0EEE4)', boxShadow: '0 30px 70px rgba(30,18,12,0.35)' }) }}
          {...({ dataSet: { medalrise: '1' } } as object)}>
          <View {...({ dataSet: { medalspin: '1' } } as object)}>
            <MedalArt width={186} shine />
          </View>
          <Text style={{ fontSize: 29, fontWeight: '700', color: '#A0573A', textAlign: 'center' }}>{title}</Text>
          <View style={{ gap: 2 }}>
            {lines.map((line, i) => (
              <Text key={line} style={{ fontSize: 17, lineHeight: 26, fontWeight: i && i === lines.length - 1 ? '600' : '400', color: C.text, textAlign: 'center' }}>{line}</Text>
            ))}
          </View>
          <View style={{ alignSelf: 'stretch', marginTop: 6 }}><Btn label={button} onPress={onClose} /></View>
        </View>
      </ScrollView>
    </Modal>
  );
}

/** What the celebration says. An unlimited plan has no quota, so it never says she used "all" of anything. */
function celebration(m: Medal): string[] {
  if (m.month.slice(0, 7) !== todayYmd().slice(0, 7)) return [`השלמת את היעד של ${medalMonth(m.month)}`, medalCount(m)];
  return m.plan === 'unlimited'
    ? [`${m.goal} אימונים החודש!`, 'את בלתי ניתנת לעצירה']
    : ['השלמת את היעד החודשי שלך', medalCount(m)];
}

/** For anyone with a plan, the owner included. Looks whenever she is on the home screen; each medal is celebrated once, on any device. */
export function MedalPopup() {
  const { session, profile } = useAuth();
  const [fresh, setFresh] = useState<Medal[]>([]);
  const userId = session?.user.id;
  const onHome = usePathname() === '/';

  const look = useCallback(() => {
    if (!userId || !profile || !onHome) return;
    fetchMyMedals().then((all) => setFresh((all ?? []).filter((m) => !m.seen)));
  }, [userId, profile, onHome]);
  useEffect(() => { look(); }, [look]);
  // coming back to an app that stayed open in the background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') look(); });
    return () => sub.remove();
  }, [look]);

  if (!fresh.length || !onHome) return null;
  const close = () => {
    markMedalsSeen(fresh.map((m) => m.month));
    setFresh([]);
  };
  return <MedalDialog title="כל הכבוד!" lines={celebration(fresh[0])} button="ממשיכות" onClose={close} />;
}
