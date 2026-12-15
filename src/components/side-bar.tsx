// The admin's side menu on a wide screen. It takes the place of the bottom tabs (see (app)/_layout.tsx).
import { usePathname, useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { BRAND } from '@/lib/brand';
import { BADGE_TONES, GLASS, webOnly } from '@/lib/theme';

const C = BRAND.colors;
type Item = { label: string; path: string; also?: string[] }; // `also`: other address beginnings that belong to the item

const MAIN: Item[] = [
  { label: 'בית', path: '/' },
  { label: 'לו״ז', path: '/schedule', also: ['/admin/class/'] },
  { label: 'מתכונים', path: '/recipes' },
  { label: 'פרופיל', path: '/profile', also: ['/legal', '/personal'] },
];
const ADMIN: Item[] = [
  { label: 'מתאמנות ומנויים', path: '/admin/members', also: ['/admin/member/'] },
  { label: 'אימון חדש', path: '/admin/new-class' },
  { label: 'הודעה חדשה', path: '/admin/new-message' },
  { label: 'עריכת מתכונים', path: '/admin/recipes', also: ['/admin/recipe/'] },
  { label: 'סוגי אימונים', path: '/admin/class-types' },
  { label: 'עריכת תקנון ונוהל', path: '/admin/legal' },
  { label: 'יומן גוגל', path: '/admin/studio-calendar' },
  { label: 'נתוני שימוש', path: '/admin/usage' },
];

const isActive = (path: string, item: Item) =>
  path === item.path || (item.path !== '/' && path.startsWith(`${item.path}/`)) || !!item.also?.some((a) => path.startsWith(a));

export function SideBar() {
  const router = useRouter();
  const path = usePathname();
  const link = (item: Item) => {
    const active = isActive(path, item);
    return (
      <Pressable key={item.path} accessibilityRole="link" {...(active ? { 'aria-current': 'page' } : null)}
        onPress={() => router.navigate(item.path as never)}
        style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: active ? BADGE_TONES.brand.bg : 'transparent' }}>
        <Text style={{ fontSize: 15, fontWeight: active ? '600' : '400', color: active ? BADGE_TONES.brand.fg : C.text, textAlign: 'right' }}>{item.label}</Text>
      </Pressable>
    );
  };
  return (
    // the same wash as the screens beside it, so the menu floats on one background
    <View style={{ width: 252, padding: 16, backgroundColor: C.background, ...webOnly({ backgroundImage: 'linear-gradient(168deg, #F8F4EA 0%, #FCFAF6 30%, #F9F6EF 68%, #F5F0E4 100%)' }) }}>
      <View accessibilityLabel="תפריט" style={[GLASS.bar, { flex: 1, borderRadius: 28, borderWidth: 1, overflow: 'hidden' }]}>
        <ScrollView contentContainerStyle={{ paddingVertical: 18, paddingHorizontal: 12, gap: 4 }}>
          <Text style={{ fontSize: 12, fontWeight: '500', letterSpacing: 3, color: C.textMuted, textAlign: 'center', writingDirection: 'ltr', paddingBottom: 10 }}>MOVE WITH TAMAR</Text>
          {MAIN.map(link)}
          <Text style={{ fontSize: 12.5, fontWeight: '600', color: C.textMuted, textAlign: 'right', paddingTop: 14, paddingBottom: 4, paddingHorizontal: 14 }}>ניהול</Text>
          {ADMIN.map(link)}
        </ScrollView>
      </View>
    </View>
  );
}
