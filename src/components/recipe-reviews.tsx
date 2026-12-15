// The reviews card of a recipe and the form for writing one (mockup: docs/features-dec13-mockup.html, part 2).
import { useState } from 'react';
import { Image, Pressable, Text, TextInput, View } from 'react-native';

import { ImagePicker } from '@/components/image-picker';
import { LinkBtn } from '@/components/recipe-parts';
import { Btn, C, Card, ErrorText, Title } from '@/components/ui';
import { fullDate, ymdOf } from '@/lib/dates';
import { deleteReview, saveReview, shrinkPhoto, type Review } from '@/lib/reviews';
import { GLASS } from '@/lib/theme';

const GOLD = '#B8862B';
const EMPTY = '#D9CFBD';

/** Five stars, filled from the reading side. A row of separate stars, so right-to-left is kept. */
function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <View accessibilityRole="image" accessibilityLabel={`דירוג ${value} מתוך 5`} style={{ flexDirection: 'row', gap: 1 }}>
      {[1, 2, 3, 4, 5].map((n) => <Text key={n} style={{ fontSize: size, color: n <= Math.round(value) ? GOLD : EMPTY }}>★</Text>)}
    </View>
  );
}

/** "★ 4.8 (12)" on a recipe in the list. */
export function RatingLine({ average, reviews }: { average?: number; reviews?: number }) {
  if (!reviews) return <Text style={{ fontSize: 12, color: C.textMuted, textAlign: 'right' }}>עוד לא דורג</Text>;
  return (
    <View accessible accessibilityLabel={`דירוג ${average} מתוך 5, ${reviews} ביקורות`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Text style={{ fontSize: 13, color: GOLD }}>★</Text>
      <Text style={{ fontSize: 12.5, fontWeight: '600', color: C.text }}>{average!.toFixed(1)}</Text>
      <Text style={{ fontSize: 12, color: C.textMuted }}>({reviews})</Text>
    </View>
  );
}

export function ReviewsCard({ reviews, admin, onWrite, onDeleted }: {
  reviews: Review[]; admin: boolean; onWrite: () => void; onDeleted: () => void;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const average = reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;
  const mine = reviews.some((r) => r.mine);

  async function remove(id: string) {
    setBusy(true);
    setError('');
    const { error: failed } = await deleteReview(id);
    setBusy(false);
    setAsking(null);
    if (failed) setError('לא הצלחנו למחוק. נסי שוב.');
    else onDeleted();
  }

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>ביקורות</Text>
        {reviews.length > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Stars value={average} />
            <Text style={{ fontSize: 13, color: C.textMuted }}>{average.toFixed(1)} · {reviews.length}</Text>
          </View>
        )}
      </View>
      <Btn label={mine ? 'עריכת הדירוג שלי' : 'לדרג את המתכון'} variant={mine ? 'secondary' : 'primary'} onPress={onWrite} />
      {reviews.length === 0 && <Text style={{ fontSize: 14, color: C.textMuted, textAlign: 'right' }}>עוד אין ביקורות.</Text>}
      {!!error && <ErrorText>{error}</ErrorText>}
      {reviews.map((r, i) => (
        <View key={r.review_id} style={{ gap: 6, paddingTop: i ? 10 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: 'rgba(92,74,66,0.10)' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ flex: 1, fontSize: 13, color: C.textMuted, textAlign: 'right' }}>
              <Text style={{ fontWeight: '600', color: C.text }}>{r.author}</Text>{` · ${fullDate(ymdOf(new Date(r.written_at)))}`}
            </Text>
            <Stars value={r.rating} />
          </View>
          {!!r.body && <Text style={{ fontSize: 14, color: C.text, textAlign: 'right', lineHeight: 21, writingDirection: 'rtl' }}>{r.body}</Text>}
          {r.photo && <Image source={{ uri: r.photo }} style={{ width: '100%', height: 180, borderRadius: 18 }} resizeMode="cover" accessibilityLabel={`התמונה של ${r.author}`} />}
          {(r.mine || admin) && (asking === r.review_id ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <Text style={{ fontSize: 13.5, color: C.text }}>למחוק את הביקורת?</Text>
              <LinkBtn label="כן, למחוק" danger disabled={busy} onPress={() => remove(r.review_id)} />
              <LinkBtn label="ביטול" disabled={busy} onPress={() => setAsking(null)} />
            </View>
          ) : (
            <View style={{ flexDirection: 'row' }}>
              <LinkBtn label="מחיקה" danger onPress={() => setAsking(r.review_id)} />
            </View>
          ))}
        </View>
      ))}
    </Card>
  );
}

/** "איך יצא?": stars are required, words and a photo are not. Starts from her own review when she has one. */
export function ReviewForm({ recipeId, mine, onDone, onCancel }: {
  recipeId: string; mine?: Review; onDone: () => void; onCancel: () => void;
}) {
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [body, setBody] = useState(mine?.body ?? '');
  const [photo, setPhoto] = useState<string | null>(mine?.photo ?? null);
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pick(file: File) {
    setPreparing(true);
    setError('');
    try {
      const small = await shrinkPhoto(file);
      if (small) setPhoto(small);
      else setError('התמונה גדולה מדי. נסי תמונה אחרת.');
    } catch {
      setError('לא הצלחנו לקרוא את התמונה. נסי תמונה אחרת.');
    }
    setPreparing(false);
  }

  async function publish() {
    setBusy(true);
    setError('');
    const { error: failed } = await saveReview(recipeId, rating, body.trim(), photo);
    setBusy(false);
    if (failed) setError('לא הצלחנו לפרסם. נסי שוב.');
    else onDone();
  }

  return (
    <>
      <Title>איך יצא?</Title>
      <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} כוכבים`} accessibilityState={{ selected: n === rating }}
            onPress={() => setRating(n)} style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 38, color: n <= rating ? GOLD : EMPTY }}>★</Text>
          </Pressable>
        ))}
      </View>
      <TextInput value={body} onChangeText={setBody} multiline maxLength={500} placeholder="כמה מילים (לא חובה)" placeholderTextColor="#8C7C72"
        accessibilityLabel="כמה מילים (לא חובה)"
        style={{ ...GLASS.input, minHeight: 100, borderRadius: 18, padding: 14, fontSize: 16, color: C.text, textAlign: 'right', writingDirection: 'rtl', textAlignVertical: 'top' }} />
      <ImagePicker imageUrl={photo} busy={preparing} onPick={pick} onRemove={() => setPhoto(null)} />
      {!!error && <ErrorText>{error}</ErrorText>}
      <Btn label="פרסום" busy={busy} disabled={!rating || preparing} onPress={publish} />
      <Btn label="ביטול" variant="secondary" disabled={busy} onPress={onCancel} />
    </>
  );
}
