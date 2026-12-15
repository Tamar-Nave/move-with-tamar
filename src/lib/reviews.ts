// Recipe ratings and reviews (migration 036). Signed-in members see each other's reviews with the writer's first
// name. Before the migration has run, reading answers null and the screens look as they did without it.
import { supabase } from '@/lib/supabase';

export type Review = { review_id: string; rating: number; body: string; photo: string | null; written_at: string; author: string; mine: boolean };
export type Rating = { average: number; reviews: number };

export async function fetchRatings(): Promise<Record<string, Rating> | null> {
  try {
    const { data, error } = await supabase.rpc('recipe_ratings');
    if (error || !Array.isArray(data)) return null;
    const out: Record<string, Rating> = {};
    for (const r of data as { recipe_id: string; average: number; reviews: number }[]) {
      out[r.recipe_id] = { average: Number(r.average), reviews: r.reviews };
    }
    return out;
  } catch {
    return null;
  }
}

/** Her own review first. Null = not available. */
export async function fetchReviews(recipeId: string): Promise<Review[] | null> {
  try {
    const { data, error } = await supabase.rpc('recipe_reviews_of', { p_recipe: recipeId });
    return error || !Array.isArray(data) ? null : (data as Review[]);
  } catch {
    return null;
  }
}

export const saveReview = (recipeId: string, rating: number, body: string, photo: string | null) =>
  supabase.rpc('save_review', { p_recipe: recipeId, p_rating: rating, p_body: body, p_photo: photo });

export const deleteReview = (reviewId: string) => supabase.rpc('delete_review', { p_review: reviewId });

/** The database refuses a longer photo. */
const PHOTO_LIMIT = 220000;

/**
 * A review photo travels inside the review itself and loads with the recipe page, so it is made small:
 * JPEG, aiming well under the limit. Returns null if even the smallest try does not fit (web only).
 */
export async function shrinkPhoto(file: File): Promise<string | null> {
  const img = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  let fits: string | null = null;
  for (const [max, quality] of [[900, 0.78], [800, 0.7], [700, 0.62], [600, 0.55], [480, 0.5], [360, 0.45]]) {
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; // a see-through picture would turn black as a JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', quality);
    if (url.length <= PHOTO_LIMIT) {
      fits = url;
      if (url.length <= 130000) break;
    }
  }
  return fits;
}
