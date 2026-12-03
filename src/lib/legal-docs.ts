// The terms and the privacy policy that are in force: the latest version the owner saved (migration 034),
// or the texts inside the app (version 1) when she has not edited them, or when the database can't be reached.
import { DEFAULT_LEGAL_VERSION, PRIVACY, TERMS, type LegalSection } from '@/lib/legal';
import { supabase } from '@/lib/supabase';

export type LegalDocs = { version: number; terms: LegalSection[]; privacy: LegalSection[] };

export const DEFAULT_DOCS: LegalDocs = { version: DEFAULT_LEGAL_VERSION, terms: TERMS, privacy: PRIVACY };

const isSections = (value: unknown): value is LegalSection[] =>
  Array.isArray(value) && value.length > 0 && value.every((s) => s && typeof s.title === 'string' && Array.isArray(s.items) && s.items.every((i: unknown) => typeof i === 'string'));

/** Never throws: a failure gives the texts of the app itself. */
export async function fetchLegalDocs(): Promise<LegalDocs> {
  try {
    const { data, error } = await supabase.from('legal_versions').select('version, terms, privacy').order('version', { ascending: false }).limit(1);
    const row = (data as { version: number; terms: unknown; privacy: unknown }[] | null)?.[0];
    if (error || !row || !isSections(row.terms) || !isSections(row.privacy)) return DEFAULT_DOCS;
    return { version: row.version, terms: row.terms, privacy: row.privacy };
  } catch {
    return DEFAULT_DOCS;
  }
}

/** The owner saves. `newVersion`: every member approves again. Returns the version in force, or null if it failed. */
export async function saveLegalDocs(terms: LegalSection[], privacy: LegalSection[], newVersion: boolean): Promise<number | null> {
  const { data, error } = await supabase.rpc('save_legal_texts', { p_terms: terms, p_privacy: privacy, p_new_version: newVersion });
  return error || typeof data !== 'number' ? null : data;
}
