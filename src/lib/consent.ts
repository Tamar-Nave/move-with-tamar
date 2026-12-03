// Did the signed-in member approve the terms and privacy policy now in force (migrations 033 and 034)?
import { DEFAULT_LEGAL_VERSION } from '@/lib/legal';
import { fetchLegalDocs } from '@/lib/legal-docs';
import { supabase } from '@/lib/supabase';

const KEY = 'terms-accepted-';
const WAIT_MS = 6000;

/** An approval seen on this device is remembered (with its version), so the next opening doesn't wait for the network. */
function remembered(userId: string, version: number): boolean {
  try { return localStorage.getItem(KEY + userId) === String(version); } catch { return false; }
}
function remember(userId: string, version: number) {
  try { localStorage.setItem(KEY + userId, String(version)); } catch { /* it will just be checked again */ }
}

/** When she approved this version (an ISO time), null = not yet, undefined = couldn't check. */
export async function fetchMyAcceptance(userId: string, version: number = DEFAULT_LEGAL_VERSION): Promise<string | null | undefined> {
  const { data, error } = await supabase.from('terms_acceptances').select('accepted_at')
    .eq('user_id', userId).eq('version', version).maybeSingle();
  if (error) return undefined;
  const at = (data as { accepted_at: string } | null)?.accepted_at ?? null;
  if (at) remember(userId, version);
  return at;
}

/**
 * Only a clear "not yet" asks her to approve. Offline, slow or before the migration, she gets in.
 * Returns the version in force too, which is the one she approves.
 */
export async function needsAcceptance(userId: string): Promise<{ needed: boolean; version: number }> {
  const late = new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), WAIT_MS));
  const docs = await Promise.race([fetchLegalDocs(), late]);
  if (!docs) return { needed: false, version: DEFAULT_LEGAL_VERSION };
  if (remembered(userId, docs.version)) return { needed: false, version: docs.version };
  const at = await Promise.race([fetchMyAcceptance(userId, docs.version), late]);
  return { needed: at === null, version: docs.version };
}

export async function acceptTerms(userId: string, version: number): Promise<boolean> {
  const { error } = await supabase.rpc('accept_terms', { p_version: version });
  if (!error) remember(userId, version);
  return !error;
}
