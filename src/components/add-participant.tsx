// The card for adding a member to a class by hand: who, to the class or the waiting list, and how to charge.
import { Text, View } from 'react-native';

import { Btn, Card, Chip, C, Label, Muted } from '@/components/ui';
import { fullName } from '@/lib/members';
import type { ClassRoster } from '@/lib/use-class-roster';

/** `search`: on the computer screen, narrows the list of names while typing. The chosen name always stays. */
export function AddParticipant({ r, search = '' }: { r: ClassRoster; search?: string }) {
  const { available, pick, setPick, chosen, asWaitlist, setAsWaitlist, mode, setMode, noEntries, busy, addMember, closeAdd } = r;
  const wanted = search.trim().toLowerCase();
  const shown = available.filter((m) => !wanted || m.profile.id === pick || fullName(m.profile).toLowerCase().includes(wanted));
  return (
    <Card style={{ borderColor: C.primary, borderWidth: 2 }}>
      <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>הוספת מתאמנת</Text>
      {available.length === 0 && <Muted>כל המתאמנות כבר רשומות.</Muted>}
      {available.length > 0 && shown.length === 0 && <Muted>לא נמצאה מתאמנת בשם הזה שאפשר להוסיף.</Muted>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {shown.map((m) => <Chip key={m.profile.id} label={fullName(m.profile)} selected={pick === m.profile.id} onPress={() => setPick(m.profile.id)} />)}
      </View>
      {chosen && (
        <>
          <Label>לאן להוסיף?</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="לאימון" selected={!asWaitlist} onPress={() => setAsWaitlist(false)} />
            <Chip label="לרשימת ההמתנה" selected={asWaitlist} onPress={() => setAsWaitlist(true)} />
          </View>
          {!asWaitlist && (
            <>
              {noEntries && <Text style={{ color: C.warning, textAlign: 'right' }}>לא נשארו לה כניסות בחודש של האימון. אפשר לרשום אותה בכל זאת:</Text>}
              <Label>איך לרשום?</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Chip label="וחיוב כניסה" selected={mode === 'charge'} onPress={() => setMode('charge')} />
                <Chip label="בלי חיוב" selected={mode === 'free'} onPress={() => setMode('free')} />
                <Chip label="והוספת כניסה" selected={mode === 'add'} onPress={() => setMode('add')} />
              </View>
              <Muted>{mode === 'charge' ? 'תרד לה כניסה אחת.' : mode === 'free' ? 'לא תרד לה כניסה.' : 'תתווסף לה כניסה, ותרד כניסה על האימון. בפועל היא לא מפסידה כלום.'}</Muted>
            </>
          )}
          {asWaitlist && <Muted>היא תתווסף לסוף התור. כשיתפנה מקום היא תקבל הצעה.</Muted>}
          <Btn label={asWaitlist ? `הוספת ${chosen.profile.first_name} לרשימת ההמתנה` : `רישום של ${chosen.profile.first_name}`} busy={busy} onPress={addMember} />
        </>
      )}
      <Btn label="סגירה" variant="secondary" onPress={closeAdd} />
    </Card>
  );
}
