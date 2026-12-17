// The monthly medals. The database decides who earned one (migration 037); the app only reads and marks "shown".
import { supabase } from '@/lib/supabase';

export type Medal = {
  month: string; // YYYY-MM-01
  earned_at: string;
  plan: 'unlimited' | 'monthly_8';
  goal: number;
  completed: number;
  seen: boolean;
};

/** Newest first. null when medals are not available (no connection, or the migration has not run). */
export async function fetchMyMedals(): Promise<Medal[] | null> {
  const { data, error } = await supabase.rpc('my_medals');
  return error || !Array.isArray(data) ? null : (data as Medal[]);
}

/** The owner only: one member's medals, or everyone's. null before migration 038, and then nothing is shown. */
export async function fetchAdminMedals(userId?: string): Promise<(Omit<Medal, 'seen'> & { user_id: string })[] | null> {
  const { data, error } = await supabase.rpc('admin_medals', userId ? { p_user: userId } : {});
  return error || !Array.isArray(data) ? null : (data as (Omit<Medal, 'seen'> & { user_id: string })[]);
}

export async function markMedalsSeen(months: string[]): Promise<void> {
  await supabase.rpc('mark_medals_seen', { p_months: months });
}

export const medalMonth = (month: string) =>
  new Date(`${month}T12:00:00Z`).toLocaleDateString('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** "8 מתוך 8 אימונים", or only the number on an unlimited plan (it has no quota). */
export const medalCount = (m: Medal) =>
  m.plan === 'unlimited' ? `${m.completed} אימונים` : `${Math.min(m.completed, m.goal)} מתוך ${m.goal} אימונים`;
