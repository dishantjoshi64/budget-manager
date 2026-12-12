import type { Category, Rule } from '../../../shared/types';
import { FALLBACK_CATEGORY_ID } from '../../../shared/defaults';
import { normalizeMerchant } from './text';

/** True if the normalized merchant contains the pattern as whole words ("BELL" is not in "CAMPBELL"). */
export function patternMatches(normalizedMerchant: string, pattern: string): boolean {
  return !!pattern && ` ${normalizedMerchant} `.includes(` ${pattern} `);
}

/** The rule whose pattern is the longest one contained in the merchant, if any. */
export function matchRule(merchant: string, rules: readonly Rule[]): Rule | null {
  const norm = normalizeMerchant(merchant);
  if (!norm) return null;
  let best: Rule | null = null;
  for (const r of rules) {
    if (patternMatches(norm, r.pattern) && (!best || r.pattern.length > best.pattern.length)) best = r;
  }
  return best;
}

/** The pattern saved when the user files a merchant under a category. */
export function ruleFor(merchant: string): string {
  return normalizeMerchant(merchant);
}

/** A trip that covers this date, if any. A trip switched on by hand wins over dated ones. */
export function activeTripOn(date: string, categories: readonly Category[]): Category | null {
  const trips = categories.filter((c) => c.kind === 'trip' && !c.archived);
  const manual = trips.find((t) => t.tripActive);
  if (manual) return manual;
  return (
    trips.find((t) => t.tripStart && t.tripStart <= date && (!t.tripEnd || date <= t.tripEnd)) ?? null
  );
}

export interface CategoryChoice {
  categoryId: string;
  /** How the category was chosen, shown in the app. */
  reason: 'explicit' | 'rule' | 'trip' | 'guess' | 'fallback';
  /** The rule's category before a trip took over, so the trip can be undone. */
  ruleCategoryId?: string;
}

/**
 * Picks a category:
 * 1. one given explicitly (manual entry, receipt line)
 * 2. a learned rule for the merchant
 * 3. a hint from the source (e.g. Skip -> eating out), then a guess (e.g. from AI)
 * 4. "Other"
 * An active trip then takes over, except for fixed bills (rent, insurance, ...).
 */
export function chooseCategory(args: {
  merchant: string;
  date: string;
  categories: readonly Category[];
  rules: readonly Rule[];
  explicitId?: string;
  hintId?: string;
  guess?: (merchant: string) => string | null;
}): CategoryChoice {
  const { merchant, date, categories, rules, explicitId, hintId, guess } = args;
  const valid = (id: string | null | undefined): id is string =>
    !!id && categories.some((c) => c.id === id && !c.archived);

  if (valid(explicitId)) return { categoryId: explicitId, reason: 'explicit' };

  let base: CategoryChoice;
  const rule = matchRule(merchant, rules);
  if (rule && valid(rule.categoryId)) base = { categoryId: rule.categoryId, reason: 'rule' };
  else if (valid(hintId)) base = { categoryId: hintId, reason: 'guess' };
  else {
    const g = guess ? safe(() => guess(merchant)) : null;
    base = valid(g) ? { categoryId: g, reason: 'guess' } : { categoryId: FALLBACK_CATEGORY_ID, reason: 'fallback' };
  }

  const baseCat = categories.find((c) => c.id === base.categoryId);
  const trip = activeTripOn(date, categories);
  if (trip && !baseCat?.fixed) return { categoryId: trip.id, reason: 'trip', ruleCategoryId: base.categoryId };
  return base;
}

function safe<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}
