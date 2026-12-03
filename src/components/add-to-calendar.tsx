// "Add this class to my calendar". She picks a calendar once; the choice stays on this device.
import { useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { LinkBtn } from '@/components/recipe-parts';
import { Btn, C, Card } from '@/components/ui';
import { downloadCalendarFile, googleCalendarUrl, isIosDevice, openAppleCalendar } from '@/lib/calendar';
import type { ClassRow } from '@/lib/classes';
import { dateTimeLabel } from '@/lib/dates';
import { webOnly } from '@/lib/theme';

type Choice = 'apple' | 'google' | 'file';
const KEY = 'calendar-choice';
const NAMES: Record<Choice, string> = { apple: 'היומן של אייפון', google: 'יומן Google', file: 'יומן סמסונג או אחר' };

/** The card has a colour of its own (a smoky sage, chosen by the owner), so it stands out from the terracotta of the page. */
const COLOR = { main: '#5A6E5C', light: '#6F8571', soft: '#E3EAE3' };

/** The calendars that make sense on this device. */
const choices = (): Choice[] => (isIosDevice() ? ['apple', 'google'] : ['google', 'file']);

function readChoice(): Choice | null {
  try {
    const saved = localStorage.getItem(KEY) as Choice | null;
    return saved && choices().includes(saved) ? saved : null;
  } catch { return null; } // private browsing, etc.
}

export function AddToCalendar({ cls }: { cls: ClassRow }) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const [changing, setChanging] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => { setChoice(readChoice()); }, []);

  function add(which: Choice) {
    if (which === 'apple') openAppleCalendar(cls);
    else if (which === 'google') Linking.openURL(googleCalendarUrl(cls));
    else downloadCalendarFile(cls);
    setDownloaded(which === 'file');
  }

  function pick(which: Choice) {
    try { localStorage.setItem(KEY, which); } catch { /* the choice just won't be remembered */ }
    setChoice(which);
    setChanging(false);
    add(which);
  }

  const picking = !choice || changing;
  const offered = (which: Choice) => (picking ? choices().includes(which) : choice === which);
  const note = (text: string) => <Text style={{ fontSize: 13.5, lineHeight: 21, color: C.textMuted, textAlign: 'right' }}>{text}</Text>;

  return (
    <Card style={{ borderColor: `${COLOR.main}77`, borderWidth: 1.5 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {/* the soft icon tile with the small + of the health declaration card */}
        <View style={{ width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: COLOR.soft, ...webOnly({ backgroundImage: `linear-gradient(150deg, ${COLOR.soft}, #FDFBF7)` }) }}>
          <Icon name="calendar" color={COLOR.main} size={20} />
          <View style={{ position: 'absolute', bottom: -3, left: -3, width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#FFFEFC', backgroundColor: COLOR.main, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700', lineHeight: 13 }}>+</Text>
          </View>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 15.5, fontWeight: '600', color: C.text, textAlign: 'right' }}>להוסיף את האימון ליומן?</Text>
          <Text style={{ fontSize: 12.5, color: C.textMuted, textAlign: 'right' }}>{dateTimeLabel(cls.starts_at)}</Text>
        </View>
      </View>
      {/* The iPhone's own screen has a ✓ at the top that only closes it. We cannot change that screen, so we say it first. */}
      {offered('apple') && (
        <Text style={{ fontSize: 14.5, fontWeight: '700', lineHeight: 22, color: C.text, textAlign: 'right' }}>
          במסך שייפתח לוחצים למטה על ״הוספה ללוח השנה״. ה־✓ למעלה רק סוגר, בלי להוסיף.
        </Text>
      )}
      {offered('google') && note(`ביומן Google: אחרי השמירה סוגרים את החלון וחוזרים לאפליקציה.${isIosDevice() ? '' : ' האימון יופיע גם ביומן סמסונג, אם חשבון Google מחובר אליו.'}`)}
      {picking ? (
        <>
          {note('בוחרים יומן פעם אחת:')}
          {choices().map((which) => <Btn key={which} label={NAMES[which]} variant="secondary" onPress={() => pick(which)} />)}
        </>
      ) : (
        <>
          <Pressable accessibilityRole="button" onPress={() => add(choice)}
            style={({ pressed }) => [{
              minHeight: 48, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 8,
              backgroundColor: COLOR.main, transform: [{ scale: pressed ? 0.98 : 1 }],
              ...webOnly({ backgroundImage: `linear-gradient(135deg, ${COLOR.main} 0%, ${COLOR.light} 100%)`, boxShadow: `0 10px 20px ${COLOR.main}47` }),
            }]}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: '#fff', textAlign: 'center' }}>הוספה ליומן</Text>
          </Pressable>
          <LinkBtn label={`החלפת יומן (עכשיו: ${NAMES[choice]})`} onPress={() => setChanging(true)} />
        </>
      )}
      {downloaded && note('אם הטלפון שואל, לוחצים "הורדה" ואז "פתיחה", ובוחרים את היומן.')}
    </Card>
  );
}
