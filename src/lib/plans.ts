// Membership kinds, their names and the columns they become. Pure functions only.
export type PlanKey = 'unlimited' | 'monthly_8';
export type PlanChoice = { kind: 'none' | 'monthly_8' | 'unlimited' | 'custom'; entries: number | null };

export const DEFAULT_ENTRIES = 8;
export const MAX_ENTRIES = 60;

export const planLabel = (m: { plan: PlanKey; entries_per_month?: number | null }): string => {
  if (m.plan === 'unlimited') return 'ללא הגבלה';
  const n = m.entries_per_month ?? DEFAULT_ENTRIES;
  return n === 1 ? 'כניסה אחת בחודש' : `${n} כניסות בחודש`;
};

export const choiceOf = (m: { plan: PlanKey; entries_per_month: number }): PlanChoice =>
  m.plan === 'unlimited' ? { kind: 'unlimited', entries: null }
    : m.entries_per_month === DEFAULT_ENTRIES ? { kind: 'monthly_8', entries: null }
      : { kind: 'custom', entries: m.entries_per_month };

export const validChoice = (c: PlanChoice): boolean =>
  c.kind !== 'custom' || (c.entries != null && Number.isInteger(c.entries) && c.entries >= 1 && c.entries <= MAX_ENTRIES);

/** The two membership columns for a choice other than "none". */
export const planColumns = (c: PlanChoice): { plan: PlanKey; entries_per_month: number } => ({
  plan: c.kind === 'unlimited' ? 'unlimited' : 'monthly_8',
  entries_per_month: c.kind === 'custom' ? c.entries! : DEFAULT_ENTRIES,
});
