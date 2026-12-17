// Pausing registration for a member who has not paid by the 10th (migration 035). The rules live in the database;
// before the migration has run, every function here answers "nothing", so no screen changes.
import { supabase } from '@/lib/supabase';

/** What a member is told about herself: a warning (the 8th to the 10th), or that her registration is paused. */
export type PaymentStatus = { state: 'warning' | 'held'; title: string; body: string };

export async function fetchMyPaymentStatus(): Promise<PaymentStatus | null> {
  try {
    const { data, error } = await supabase.rpc('my_payment_status');
    const status = data as PaymentStatus | null;
    return !error && (status?.state === 'warning' || status?.state === 'held') ? status : null;
  } catch {
    return null;
  }
}

export type PaymentSettings = {
  auto_on: boolean; warn_text: string; held_text: string; open_text: string;
  warn_day?: number; hold_day?: number; // migration 041; before it the days are 8 and 11 and can't be changed
};
export type Unpaid = { user_id: string; has_push: boolean };

/** The admin only. Null = not available. */
export async function fetchPaymentAdmin(): Promise<{ settings: PaymentSettings; unpaid: Unpaid[] } | null> {
  try {
    const [s, u] = await Promise.all([
      supabase.from('payment_settings').select('*'), // '*': works before and after migration 041
      supabase.rpc('admin_unpaid'),
    ]);
    const settings = (s.data as PaymentSettings[] | null)?.[0];
    if (s.error || u.error || !settings) return null;
    return { settings, unpaid: (u.data as Unpaid[] | null) ?? [] };
  } catch {
    return null;
  }
}

export const savePaymentSettings = (values: Partial<PaymentSettings>) =>
  supabase.from('payment_settings').update(values).eq('id', true);

export const holdRegistration = (userIds: string[]) => supabase.rpc('admin_hold_registration', { p_users: userIds });
