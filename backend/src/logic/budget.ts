import type { Category, CategorySummary, Transaction } from '../../../shared/types';
import { monthOf, round2 } from './text';

/**
 * Spending per category for a month. Trips are summed over their whole life,
 * not per month, since a trip budget is a total.
 */
export function summarize(
  month: string,
  categories: readonly Category[],
  txns: readonly Transaction[],
): { summaries: CategorySummary[]; totalSpent: number; totalBudget: number } {
  const summaries: CategorySummary[] = [];
  let totalSpent = 0;
  let totalBudget = 0;

  for (const c of categories) {
    if (c.archived && c.kind !== 'trip') continue;
    const relevant = txns.filter(
      (t) => t.categoryId === c.id && (c.kind === 'trip' || monthOf(t.date) === month),
    );
    const spent = round2(relevant.filter((t) => t.status === 'posted').reduce((s, t) => s + t.amount, 0));
    const upcoming = round2(relevant.filter((t) => t.status === 'upcoming').reduce((s, t) => s + t.amount, 0));
    if (c.kind === 'trip' && relevant.length === 0 && c.archived) continue;
    summaries.push({ categoryId: c.id, spent, upcoming, budget: c.budget, ratio: c.budget > 0 ? spent / c.budget : 0 });
    if (c.kind === 'monthly') {
      totalSpent += spent;
      totalBudget += c.budget;
    }
  }
  return { summaries, totalSpent: round2(totalSpent), totalBudget: round2(totalBudget) };
}

/**
 * Alert levels newly crossed by going from `before` to `after` spent.
 * Levels are fractions of the budget, e.g. [0.75, 1].
 */
export function crossedLevels(before: number, after: number, budget: number, levels: readonly number[]): number[] {
  if (budget <= 0) return [];
  return levels.filter((l) => before < l * budget && after >= l * budget);
}

/** "Groceries: $54.20 added. $145.80 left (71% used)." */
export function spendMessage(categoryName: string, amount: number, spent: number, budget: number): string {
  const added = `${categoryName}: ${money(amount)} added.`;
  if (budget <= 0) return `${added} ${money(spent)} spent this month.`;
  const left = round2(budget - spent);
  const pct = Math.round((spent / budget) * 100);
  return left >= 0
    ? `${added} ${money(left)} left (${pct}% used).`
    : `${added} Over budget by ${money(-left)} (${pct}% used).`;
}

export function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}
