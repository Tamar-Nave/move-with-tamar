import { useWindowDimensions } from 'react-native';

import { useAuth } from '@/lib/auth';

/** Wide enough for the side menu and two columns. A tablet held upright stays on the phone layout. */
export const WIDE_FROM = 1100;

/** The computer layout is for the admin on a wide screen only. Everyone else, and every phone, keeps the app as is. */
export function useWideAdmin(): boolean {
  const { width } = useWindowDimensions();
  const { profile } = useAuth();
  return width >= WIDE_FROM && !!profile?.is_admin;
}
