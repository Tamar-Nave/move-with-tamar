import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { RecipeDisclaimer } from '@/components/recipe-disclaimer';
import { ReviewForm, ReviewsCard } from '@/components/recipe-reviews';
import { Segmented } from '@/components/segmented';
import { BackLink, Card, C, Loading, Screen, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { RECIPE_SELECT, ingredientLine, recipeCategories, shownSubstitutes, type Recipe } from '@/lib/recipes';
import { qtyLabel } from '@/lib/recipe-engine';
import { fetchReviews, type Review } from '@/lib/reviews';
import { supabase } from '@/lib/supabase';
import { GLASS, webOnly } from '@/lib/theme';
import { useWideAdmin } from '@/lib/use-wide-admin';

export default function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session, profile } = useAuth();
  const wide = useWideAdmin();
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [fav, setFav] = useState(false);
  const [tab, setTab] = useState<'ingredients' | 'steps'>('ingredients');
  const [openSubs, setOpenSubs] = useState<Set<number>>(new Set());

  // null until loaded, and before the reviews migration: then there is no card
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [writing, setWriting] = useState(false);
  const loadReviews = useCallback(() => { fetchReviews(id).then(setReviews); }, [id]);
  useEffect(() => { if (session) loadReviews(); }, [session, loadReviews]);

  useEffect(() => {
    if (!session) return;
    Promise.all([
      supabase.from('recipes').select(RECIPE_SELECT).eq('id', id).single(),
      supabase.from('recipe_favorites').select('recipe_id').eq('user_id', session.user.id).eq('recipe_id', id),
    ]).then(([r, f]) => {
      const data = r.data as Recipe | null;
      if (data?.recipe_ingredients) data.recipe_ingredients.sort((a, b) => a.position - b.position);
      setRecipe(data);
      setFav(((f.data as unknown[]) ?? []).length > 0);
      setLoaded(true);
    });
  }, [id, session]);

  async function toggleFav() {
    if (!session) return;
    setFav(!fav);
    if (fav) await supabase.from('recipe_favorites').delete().eq('user_id', session.user.id).eq('recipe_id', id);
    else await supabase.from('recipe_favorites').insert({ user_id: session.user.id, recipe_id: id });
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace('/recipes' as never));
  if (!loaded) return <Screen><Loading /></Screen>;
  if (!recipe) return <Screen><BackLink label="חזרה למתכונים" onPress={back} /><Title>המתכון לא נמצא</Title></Screen>;

  if (writing) {
    return (
      <Screen>
        <ReviewForm recipeId={recipe.id} mine={reviews?.find((r) => r.mine)} onCancel={() => setWriting(false)}
          onDone={() => { setWriting(false); loadReviews(); }} />
      </Screen>
    );
  }

  const nutrition = [
    ['קלוריות', recipe.calories, ''], ['חלבון', recipe.protein_g, ' ג׳'], ['פחמימות', recipe.carbs_g, ' ג׳'], ['שומן', recipe.fat_g, ' ג׳'],
  ].filter(([, v]) => v !== null && v !== undefined) as [string, number, string][];

  const heading = (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Title>{recipe.title}</Title>
        <Text style={{ fontSize: 14, color: C.textMuted, textAlign: 'right' }}>
          {[recipeCategories(recipe).join(', '), recipe.minutes ? `${recipe.minutes} דק׳` : null, recipe.servings ? `${recipe.servings} מנות` : null].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={fav ? 'הסרה מהמועדפים' : 'הוספה למועדפים'} onPress={toggleFav}
        style={{ ...GLASS.soft, width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={fav ? 'heartFilled' : 'heart'} size={22} color={fav ? C.primary : C.textMuted} />
      </Pressable>
    </View>
  );
  const values = (
    <>
      {nutrition.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {nutrition.map(([label, value, unit]) => (
            <View key={label} style={{ ...GLASS.card, flex: 1, borderRadius: 20, paddingVertical: 10, alignItems: 'center' }}>
              <Text style={{ fontSize: 16, fontWeight: '600', color: C.text }}>{value}{unit}</Text>
              <Text style={{ fontSize: 12, color: C.textMuted }}>{label}</Text>
            </View>
          ))}
        </View>
      )}
      {nutrition.length > 0 && <Text style={{ fontSize: 12, color: C.textMuted, textAlign: 'right' }}>ערכים תזונתיים למנה</Text>}
    </>
  );
  const ingredientRows = (
    <>
      {(recipe.recipe_ingredients ?? []).map((ing, i) => {
        const subs = shownSubstitutes(ing);
        return (
        <View key={ing.id ?? i} style={{ paddingVertical: 10, borderBottomWidth: i < (recipe.recipe_ingredients?.length ?? 0) - 1 ? 1 : 0, borderBottomColor: 'rgba(92,74,66,0.10)', gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ fontSize: 15, color: C.text, flex: 1, textAlign: 'right' }}>{ingredientLine(ing)}</Text>
            {subs.length > 0 && (
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: openSubs.has(i) }}
                onPress={() => { const n = new Set(openSubs); if (n.has(i)) n.delete(i); else n.add(i); setOpenSubs(n); }}
                style={{ ...GLASS.soft, minHeight: 34, paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, justifyContent: 'center' }}>
                <Text style={{ fontSize: 13, fontWeight: '500', color: C.primary }}>⇄ חלופה</Text>
              </Pressable>
            )}
          </View>
          {openSubs.has(i) && (
            <View style={{ backgroundColor: C.primarySoft, borderRadius: 16, padding: 12, gap: 4, ...webOnly({ backgroundImage: 'linear-gradient(150deg, #F5E6D8, #F8EFE4)' }) }}>
              {subs.map((s) => <Text key={s.id} style={{ fontSize: 14, color: C.text, textAlign: 'right' }}>• {[qtyLabel(s.qty, s.unit), s.name].filter(Boolean).join(' ')}</Text>)}
            </View>
          )}
        </View>
        );
      })}
      {(recipe.recipe_ingredients ?? []).length === 0 && <Text style={{ fontSize: 14, color: C.textMuted, textAlign: 'right', paddingVertical: 10 }}>לא הוזנו מצרכים.</Text>}
    </>
  );
  const stepsText = <Text style={{ fontSize: 15, color: C.text, textAlign: 'right', lineHeight: 24, writingDirection: 'rtl' }}>{recipe.instructions || 'לא הוזן אופן הכנה.'}</Text>;
  const picture = (height: number) => recipe.image_url && (
    <Image source={{ uri: recipe.image_url }} style={{ width: '100%', height, borderRadius: 28 }} resizeMode="cover" accessibilityLabel={recipe.title} />
  );

  // computer: the picture and the numbers on the right, ingredients and preparation side by side without tabs
  if (wide) {
    const sectionTitle = (text: string) => <Text style={{ fontSize: 16, fontWeight: '600', color: C.text, textAlign: 'right' }}>{text}</Text>;
    const side = { flexGrow: 1, flexShrink: 1, flexBasis: 260, minWidth: 0 };
    return (
      <Screen wide>
        <BackLink label="חזרה למתכונים" onPress={back} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 16 }}>
          <View style={{ width: 360, gap: 14 }}>
            {picture(260)}
            {heading}
            {values}
          </View>
          <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 }}>
            <Card style={[side, { gap: 0 }]}>{sectionTitle('מצרכים')}{ingredientRows}</Card>
            <Card style={side}>{sectionTitle('אופן הכנה')}{stepsText}</Card>
          </View>
        </View>
        {reviews && <ReviewsCard reviews={reviews} admin={!!profile?.is_admin} onWrite={() => setWriting(true)} onDeleted={loadReviews} />}
        <RecipeDisclaimer />
      </Screen>
    );
  }

  return (
    <Screen>
      <BackLink label="חזרה למתכונים" onPress={back} />
      {picture(220)}
      {heading}

      {values}

      <Segmented options={[['ingredients', 'מצרכים'], ['steps', 'אופן הכנה']] as const} value={tab} onChange={setTab} />

      {tab === 'ingredients' && (
        <Card style={{ gap: 0, paddingVertical: 4 }}>
          {ingredientRows}
        </Card>
      )}
      {tab === 'steps' && (
        <Card>
          {stepsText}
        </Card>
      )}
      {reviews && <ReviewsCard reviews={reviews} admin={!!profile?.is_admin} onWrite={() => setWriting(true)} onDeleted={loadReviews} />}
      <RecipeDisclaimer />
    </Screen>
  );
}
