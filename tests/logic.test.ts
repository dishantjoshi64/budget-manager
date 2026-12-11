import { describe, expect, it } from 'vitest';
import type { Category, Rule, Transaction } from '../shared/types';
import { chooseCategory, matchRule, ruleFor } from '../backend/src/logic/categorize';
import { crossedLevels, spendMessage, summarize } from '../backend/src/logic/budget';
import { findDuplicate } from '../backend/src/logic/dedupe';
import { splitReceipt } from '../backend/src/logic/receipt';
import { missingForMonth, recurringDate, recurringKey } from '../backend/src/logic/recurring';
import { normalizeMerchant, parseHumanDate, parseMoney } from '../backend/src/logic/text';

const cat = (id: string, extra: Partial<Category> = {}): Category => ({
  id,
  name: id,
  budget: 0,
  kind: 'monthly',
  fixed: false,
  archived: false,
  sortOrder: 0,
  ...extra,
});
const rule = (pattern: string, categoryId: string): Rule => ({ pattern, categoryId, createdAt: '', hits: 0 });
const txn = (p: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36).slice(2),
  date: '2026-12-10',
  amount: 10,
  merchant: 'X',
  categoryId: 'other',
  source: 'manual',
  status: 'posted',
  createdAt: '',
  ...p,
});

const CATS = [cat('groceries', { budget: 500 }), cat('rent', { fixed: true, budget: 2000 }), cat('other')];

describe('text helpers', () => {
  it('parses money in the formats Shortcuts and emails use', () => {
    expect(parseMoney('$1,234.56')).toBe(1234.56);
    expect(parseMoney('CA$12.50')).toBe(12.5);
    expect(parseMoney('12,50 $')).toBe(12.5);
    expect(parseMoney('-$4.00')).toBe(-4);
    expect(parseMoney('abc')).toBeNull();
  });
  it('parses dates', () => {
    expect(parseHumanDate('Nov 26, 2026')).toBe('2026-11-26');
    expect(parseHumanDate('December 9, 2026')).toBe('2026-12-09');
    expect(parseHumanDate('Recurring Dec 1, 2026')).toBe('2026-12-01');
    expect(parseHumanDate('Sept 3, 2026')).toBe('2026-09-03');
  });
  it('normalizes merchants', () => {
    expect(normalizeMerchant('Starbucks #1234 Montréal')).toBe('STARBUCKS MONTREAL');
    expect(normalizeMerchant('METRO 00123')).toBe('METRO');
  });
});

describe('categorization', () => {
  it('uses the longest matching rule', () => {
    const rules = [rule('COSTCO', 'groceries'), rule('COSTCO GAS', 'other')];
    expect(matchRule('COSTCO GAS #123', rules)?.categoryId).toBe('other');
    expect(matchRule('Costco Wholesale', rules)?.categoryId).toBe('groceries');
  });

  it('matches whole words only', () => {
    expect(matchRule('CAMPBELL RIVER STORE', [rule('BELL', 'other')])).toBeNull();
    expect(matchRule('Bell Canada', [rule('BELL', 'other')])?.categoryId).toBe('other');
  });

  it('falls back to a guess, then to Other', () => {
    expect(chooseCategory({ merchant: 'New Place', date: '2026-12-10', categories: CATS, rules: [], guess: () => 'groceries' }).categoryId).toBe('groceries');
    expect(chooseCategory({ merchant: 'New Place', date: '2026-12-10', categories: CATS, rules: [], guess: () => 'nonsense' }).categoryId).toBe('other');
  });

  it('sends spending to an active trip, but not fixed bills', () => {
    const cats = [...CATS, cat('mexico', { kind: 'trip', tripStart: '2027-01-05', tripEnd: '2027-01-12' })];
    const rules = [rule('METRO', 'groceries'), rule('LANDLORD', 'rent')];
    expect(chooseCategory({ merchant: 'Metro', date: '2027-01-06', categories: cats, rules }).categoryId).toBe('mexico');
    expect(chooseCategory({ merchant: 'Metro', date: '2027-01-20', categories: cats, rules }).categoryId).toBe('groceries');
    expect(chooseCategory({ merchant: 'Landlord', date: '2027-01-06', categories: cats, rules }).categoryId).toBe('rent');
  });

  it('a trip switched on by hand applies regardless of dates', () => {
    const cats = [...CATS, cat('weekend', { kind: 'trip', tripActive: true })];
    expect(chooseCategory({ merchant: 'Anything', date: '2030-01-01', categories: cats, rules: [] }).categoryId).toBe('weekend');
  });

  it('learned rules ignore store numbers', () => {
    expect(ruleFor('IGA #8871 LAVAL')).toBe('IGA LAVAL');
  });
});

describe('budgets', () => {
  it('sums the month, keeps upcoming separate, and totals monthly categories only', () => {
    const cats = [...CATS, cat('trip', { kind: 'trip', budget: 1000 })];
    const s = summarize('2026-12', cats, [
      txn({ categoryId: 'groceries', amount: 100 }),
      txn({ categoryId: 'groceries', amount: 50, status: 'upcoming' }),
      txn({ categoryId: 'groceries', amount: 70, date: '2026-11-30' }),
      txn({ categoryId: 'trip', amount: 300, date: '2026-11-15' }),
    ]);
    const g = s.summaries.find((x) => x.categoryId === 'groceries')!;
    expect(g).toMatchObject({ spent: 100, upcoming: 50, ratio: 0.2 });
    expect(s.summaries.find((x) => x.categoryId === 'trip')!.spent).toBe(300);
    expect(s.totalSpent).toBe(100);
    expect(s.totalBudget).toBe(2500);
  });

  it('reports each alert level once, when it is crossed', () => {
    expect(crossedLevels(300, 380, 500, [0.75, 1])).toEqual([0.75]);
    expect(crossedLevels(380, 520, 500, [0.75, 1])).toEqual([1]);
    expect(crossedLevels(300, 600, 500, [0.75, 1])).toEqual([0.75, 1]);
    expect(crossedLevels(400, 420, 500, [0.75, 1])).toEqual([]);
    expect(crossedLevels(0, 100, 0, [0.75, 1])).toEqual([]);
  });

  it('writes the Shortcut message', () => {
    expect(spendMessage('Groceries', 54.2, 354.2, 500)).toBe('Groceries: $54.20 added. $145.80 left (71% used).');
    expect(spendMessage('Groceries', 20, 520, 500)).toBe('Groceries: $20.00 added. Over budget by $20.00 (104% used).');
  });
});

describe('duplicates', () => {
  it('matches the same purchase from another source by card', () => {
    const existing = [txn({ source: 'shortcut', amount: 23.45, card: 'TD Visa 1234', merchant: 'SQ *CAFE' })];
    expect(findDuplicate({ source: 'bill-email', amount: 23.45, date: '2026-12-11', merchant: 'Cafe Olimpico', card: 'TD 1234' }, existing)).not.toBeNull();
  });
  it('does not treat two purchases from the same source as duplicates', () => {
    const existing = [txn({ source: 'shortcut', amount: 5, merchant: 'Tim Hortons' })];
    expect(findDuplicate({ source: 'shortcut', amount: 5, date: '2026-12-10', merchant: 'Tim Hortons' }, existing)).toBeNull();
  });
  it('matches by external id', () => {
    const existing = [txn({ externalId: 'chexy:X' })];
    expect(findDuplicate({ source: 'chexy', amount: 1, date: '2020-01-01', merchant: 'Y', externalId: 'chexy:X' }, existing)).not.toBeNull();
  });
});

describe('receipt split', () => {
  it('groups by category and shares tax so lines add up to the total paid', () => {
    const lines = splitReceipt(
      [
        { description: 'Milk', amount: 5, categoryId: 'groceries' },
        { description: 'Bread', amount: 3, categoryId: 'groceries' },
        { description: 'Detergent', amount: 12, categoryId: 'household' },
      ],
      21.73,
    );
    expect(lines.map((l) => l.categoryId)).toEqual(['household', 'groceries']);
    expect(lines.reduce((s, l) => s + l.amount, 0)).toBeCloseTo(21.73, 2);
    expect(lines[1]!.description).toBe('Milk, Bread');
  });
});

describe('recurring charges', () => {
  it('clamps the day to the month', () => {
    expect(recurringDate('2027-02', 31)).toBe('2027-02-28');
    expect(recurringDate('2028-02', 30)).toBe('2028-02-29');
    expect(recurringDate('2026-12', 5)).toBe('2026-12-05');
  });
  it('lists only active charges not yet entered this month', () => {
    const items = [
      { id: 'a', merchant: 'Phone', amount: 10, categoryId: 'other', day: 3, active: true },
      { id: 'b', merchant: 'Gym', amount: 20, categoryId: 'other', day: 9, active: true },
      { id: 'c', merchant: 'Old', amount: 5, categoryId: 'other', day: 1, active: false },
    ];
    const due = missingForMonth(items, '2026-12', new Set([recurringKey({ id: 'a' }, '2026-12')]));
    expect(due.map((d) => [d.item.id, d.date])).toEqual([['b', '2026-12-09']]);
  });
});
