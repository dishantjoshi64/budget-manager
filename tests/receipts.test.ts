import { describe, expect, it } from 'vitest';
import { RECEIPT_PARSERS } from '../backend/src/parsers/receipts';
import { chooseCategory } from '../backend/src/logic/categorize';
import type { Category } from '../shared/types';

// Synthetic emails in each store's format; all numbers are made up.
const parser = (name: string) => RECEIPT_PARSERS.find((p) => p.name.startsWith(name))!;

describe('store receipt emails', () => {
  it('reads an Esso app receipt', () => {
    const body =
      '| Dec 3, 2026 7:42PM Location / Emplacement 1 MAIN ST TORONTO ON Authorization / Autorisation: 01234J Payment Card / Carte de paiement: PC Mastercard Card Number / Numéro de la carte: ...1111 Amount / Montant approuvé: $45.67 |\n| TRANSACTION RECORD ESSO DATE: 2026-12-03 TIME: 19:42:33 TOTAL CAD $ 45.67 |';
    expect(parser('Esso').parse('Esso and Mobil App receipt', body, '2026-12-04')).toMatchObject({
      merchant: 'Esso',
      amount: 45.67,
      date: '2026-12-03',
      card: 'PC Mastercard 1111',
      categoryHint: 'gasoline',
      key: 'receipt:esso:2026-12-03:01234J',
    });
  });

  it('reads a Skip receipt', () => {
    const body =
      "| Here's your receipt |\n| Your order has been placed with Some Pizza for pickup. 1 Main St |\n| ORDER #123456 |\n| | Order Subtotal | $20.00 |\n| | Total HST (13%) | $2.60 |\n| | Total (CAD) | $22.60 |";
    expect(parser('Skip').parse('Your order has been placed!', body, '2026-12-05')).toMatchObject({
      merchant: 'Some Pizza (Skip)',
      amount: 22.6,
      date: '2026-12-05',
      key: 'receipt:skip:123456',
      categoryHint: 'eating-out',
    });
  });

  it('reads a Roots order and links a return to it', () => {
    const order =
      'Your Order\nis Confirmed Jane, Your order 111222 has been confirmed.\nORDER NUMBER: 111222 ORDER DATE: 01/12/2026\nSubtotal 100.00 Shipping 0.00 Tax 13.00 TOTAL 113.00 CAD';
    const ret = 'Your Order\nWas Returned Jane,\nWe have processed the item(s) you have returned from order 111222\nORDER NUMBER: 111222 ORDER DATE: 01/12/2026';
    const p = parser('Roots');
    const bought = p.parse('Your Roots order is confirmed', order, '2026-12-01')!;
    const returned = p.parse('Your Roots return confirmation', ret, '2026-12-12')!;
    expect(bought).toMatchObject({ amount: 113, categoryHint: 'shopping', key: 'receipt:roots:111222' });
    expect(returned.refundOfKey).toBe(bought.key);
    expect(returned.key).not.toBe(bought.key);
  });

  it('ignores other emails from the same senders', () => {
    expect(parser('Skip').parse('Your order is on its way', 'Your driver is nearby', '2026-12-05')).toBeNull();
    expect(parser('Roots').parse('New arrivals', 'Shop the sale', '2026-12-05')).toBeNull();
  });
});

describe('category hints', () => {
  const cats: Category[] = [
    { id: 'eating-out', name: 'Eating out', budget: 0, kind: 'monthly', fixed: false, archived: false, sortOrder: 1 },
    { id: 'other', name: 'Other', budget: 0, kind: 'monthly', fixed: false, archived: false, sortOrder: 2 },
    { id: 'vegas', name: 'Vegas', budget: 0, kind: 'trip', fixed: false, archived: false, sortOrder: 3, tripStart: '2026-12-16', tripEnd: '2026-12-18' },
  ];
  it('uses the hint when no rule matches, and a trip still wins', () => {
    expect(chooseCategory({ merchant: 'X (Skip)', date: '2026-12-10', categories: cats, rules: [], hintId: 'eating-out' }).categoryId).toBe('eating-out');
    expect(chooseCategory({ merchant: 'X (Skip)', date: '2026-12-17', categories: cats, rules: [], hintId: 'eating-out' }).categoryId).toBe('vegas');
  });
});
