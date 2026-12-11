import type { Recurring } from '../../../shared/types';
import { pad2 } from './text';

/** The charge date in a month; day 31 in February becomes the 28th/29th. */
export function recurringDate(month: string, day: number): string {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return `${month}-${pad2(Math.min(Math.max(1, Math.round(day)), last))}`;
}

export function recurringKey(r: Pick<Recurring, 'id'>, month: string): string {
  return `recurring:${r.id}:${month}`;
}

/** Active charges with no entry yet for the month, with the date each is due. */
export function missingForMonth(
  items: readonly Recurring[],
  month: string,
  existingKeys: ReadonlySet<string>,
): Array<{ item: Recurring; date: string; key: string }> {
  return items
    .filter((r) => r.active && !existingKeys.has(recurringKey(r, month)))
    .map((r) => ({ item: r, date: recurringDate(month, r.day), key: recurringKey(r, month) }));
}
