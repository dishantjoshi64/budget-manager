import type { Transaction } from '../../../shared/types';
import { daysBetween, normalizeMerchant } from './text';

/**
 * Finds an existing transaction that is the same purchase reported by another source
 * (e.g. the Apple Pay Shortcut and a bank email alert): same amount, within a day,
 * and either the same card or a similar merchant name.
 */
export function findDuplicate(
  candidate: Pick<Transaction, 'amount' | 'date' | 'merchant' | 'card' | 'source' | 'externalId'>,
  existing: readonly Transaction[],
): Transaction | null {
  if (candidate.externalId) {
    const same = existing.find((t) => t.externalId === candidate.externalId);
    if (same) return same;
  }
  if (candidate.source === 'manual' || candidate.source === 'receipt') return null;

  const words = new Set(normalizeMerchant(candidate.merchant).split(' ').filter((w) => w.length >= 3));
  return (
    existing.find((t) => {
      if (t.source === candidate.source) return false;
      if (Math.abs(t.amount - candidate.amount) > 0.005) return false;
      if (Math.abs(daysBetween(t.date, candidate.date)) > 1) return false;
      if (candidate.card && t.card && last4(candidate.card) === last4(t.card)) return true;
      return normalizeMerchant(t.merchant)
        .split(' ')
        .some((w) => words.has(w));
    }) ?? null
  );
}

function last4(card: string): string {
  return card.replace(/\D/g, '').slice(-4);
}
