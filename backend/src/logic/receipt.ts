import type { ReceiptLine } from '../../../shared/types';
import { round2 } from './text';

export interface RawReceiptItem {
  description: string;
  amount: number;
  categoryId: string;
}

/**
 * Groups receipt items by category, then scales the groups so they add up to the
 * amount actually paid (tax, discounts and tips get shared out in proportion).
 * Any rounding cent goes to the largest group.
 */
export function splitReceipt(items: readonly RawReceiptItem[], totalPaid: number): ReceiptLine[] {
  const groups = new Map<string, { amount: number; names: string[] }>();
  for (const it of items) {
    if (!Number.isFinite(it.amount)) continue;
    const g = groups.get(it.categoryId) ?? { amount: 0, names: [] };
    g.amount += it.amount;
    if (it.description) g.names.push(it.description);
    groups.set(it.categoryId, g);
  }
  const subtotal = [...groups.values()].reduce((s, g) => s + g.amount, 0);
  if (groups.size === 0 || subtotal <= 0) return [];

  const factor = totalPaid > 0 ? totalPaid / subtotal : 1;
  const lines: ReceiptLine[] = [...groups.entries()].map(([categoryId, g]) => ({
    categoryId,
    amount: round2(g.amount * factor),
    description: summarizeNames(g.names),
  }));
  const target = totalPaid > 0 ? totalPaid : subtotal;
  const diff = round2(target - lines.reduce((s, l) => s + l.amount, 0));
  if (diff !== 0) {
    const largest = lines.reduce((a, b) => (b.amount > a.amount ? b : a));
    largest.amount = round2(largest.amount + diff);
  }
  return lines.sort((a, b) => b.amount - a.amount);
}

function summarizeNames(names: string[]): string {
  const shown = names.slice(0, 3).join(', ');
  return names.length > 3 ? `${shown} +${names.length - 3} more` : shown;
}
