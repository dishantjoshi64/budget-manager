// Core operations used by the API, the email sync and the Shortcut.

import type {
  ApiRequestMap,
  Category,
  MonthState,
  Recurring,
  ReceiptParse,
  SetupImport,
  Transaction,
  TxnSource,
  TxnStatus,
} from '../../../shared/types';
import { DEFAULT_CATEGORIES, FALLBACK_CATEGORY_ID, slugify } from '../../../shared/defaults';
import { chooseCategory, matchRule, ruleFor } from '../logic/categorize';
import { crossedLevels, money, spendMessage, summarize } from '../logic/budget';
import { findDuplicate } from '../logic/dedupe';
import { splitReceipt } from '../logic/receipt';
import { missingForMonth } from '../logic/recurring';
import { monthOf, parseMoney, round2 } from '../logic/text';
import { newId, nowIso, ownerEmail, today } from './config';
import * as db from './db';
import { geminiAvailable, guessCategory, readReceipt } from './gemini';

// ---- reading -------------------------------------------------------------

export function getMonth(month: string): MonthState {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('month must be YYYY-MM');
  const categories = sortedCategories();
  const tripIds = new Set(categories.filter((c) => c.kind === 'trip').map((c) => c.id));
  const txns = db.transactions
    .all()
    .filter((t) => monthOf(t.date) === month || tripIds.has(t.categoryId))
    .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));
  const { summaries, totalSpent, totalBudget } = summarize(month, categories, txns);
  return {
    month,
    categories,
    transactions: txns,
    summaries,
    totalSpent,
    totalBudget,
    settings: db.getSettings(),
    rules: db.rules.all(),
    recurring: db.recurring.all(),
  };
}

function sortedCategories(): Category[] {
  return [...db.categories.all()].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

// ---- recording -----------------------------------------------------------

export interface NewTxn {
  date: string;
  amount: number;
  merchant: string;
  source: TxnSource;
  status?: TxnStatus;
  categoryId?: string;
  /** Likely category from the source; learned rules and trips still win. */
  categoryHint?: string;
  card?: string;
  note?: string;
  externalId?: string;
  splitGroup?: string;
}

export interface Recorded {
  txn: Transaction;
  duplicateOf?: string;
  message: string;
}

/** Categorizes, checks for duplicates, saves, and sends budget alerts. */
export function record(input: NewTxn): Recorded {
  const all = db.transactions.all();
  const dup = findDuplicate(
    { amount: input.amount, date: input.date, merchant: input.merchant, card: input.card, source: input.source, externalId: input.externalId },
    all,
  );
  if (dup) {
    return { txn: dup, duplicateOf: dup.id, message: `Already recorded: ${dup.merchant} ${money(dup.amount)}.` };
  }

  const cats = db.categories.all();
  const rules = db.rules.all();
  const choice = chooseCategory({
    merchant: input.merchant,
    date: input.date,
    categories: cats,
    rules,
    explicitId: input.categoryId,
    hintId: input.categoryHint,
    guess: geminiAvailable() ? (m) => guessAndRemember(m, cats) : undefined,
  });
  if (choice.reason === 'rule') bumpRule(input.merchant);
  // A category picked by hand for a merchant the app doesn't know yet becomes a rule.
  const pickedCat = cats.find((c) => c.id === choice.categoryId);
  if (input.source === 'manual' && choice.reason === 'explicit' && pickedCat?.kind === 'monthly' && !matchRule(input.merchant, rules)) {
    learnRule(input.merchant, choice.categoryId);
  }

  const txn: Transaction = {
    id: newId(),
    date: input.date,
    amount: round2(input.amount),
    merchant: input.merchant.trim() || 'Unknown',
    categoryId: choice.categoryId,
    source: input.source,
    status: input.status ?? 'posted',
    card: input.card,
    note: input.note,
    externalId: input.externalId,
    splitGroup: input.splitGroup,
    createdBy: safeOwner(),
    createdAt: nowIso(),
  };
  const before = spentIn(txn.categoryId, txn.date);
  db.transactions.append([txn]);
  return { txn, message: afterSpend(txn, before) };
}

/** Marks an upcoming transaction as having happened (e.g. Chexy charged the card). */
export function post(id: string, patch: Partial<Transaction>): Transaction {
  const current = db.transactions.find(id);
  if (!current) throw new Error('Transaction not found');
  const before = spentIn(current.categoryId, patch.date ?? current.date);
  const txn = db.transactions.update(id, { ...patch, status: 'posted' });
  afterSpend(txn, before);
  return txn;
}

export function updateTransaction(req: ApiRequestMap['updateTransaction']): Transaction {
  const current = db.transactions.find(req.id);
  if (!current) throw new Error('Transaction not found');
  const patch = { ...req.patch };
  if (patch.amount !== undefined) patch.amount = round2(patch.amount);
  const target = { ...current, ...patch };
  // Spending in the target category as if this transaction were not there yet.
  const countedBefore =
    current.status === 'posted' &&
    current.categoryId === target.categoryId &&
    monthOf(current.date) === monthOf(target.date);
  const before = spentIn(target.categoryId, target.date) - (countedBefore ? current.amount : 0);
  const txn = db.transactions.update(req.id, patch);
  if (req.learnRule && patch.categoryId && patch.categoryId !== current.categoryId) {
    const cat = db.categories.find(patch.categoryId);
    if (cat && cat.kind === 'monthly') learnRule(txn.merchant, patch.categoryId);
  }
  if (txn.status === 'posted') afterSpend(txn, before);
  return txn;
}

export function deleteTransaction(id: string): void {
  db.transactions.remove(id);
}

export function learnRule(merchant: string, categoryId: string): void {
  const pattern = ruleFor(merchant);
  if (!pattern) return;
  const existing = db.rules.find(pattern);
  db.rules.upsert({ pattern, categoryId, createdAt: existing?.createdAt ?? nowIso(), hits: existing?.hits ?? 0 });
}

function bumpRule(merchant: string): void {
  const rule = matchRule(merchant, db.rules.all());
  if (rule) db.rules.update(rule.pattern, { hits: rule.hits + 1 });
}

/** Asks Gemini once per merchant, then remembers the answer as a rule (you can correct it). */
function guessAndRemember(merchant: string, cats: Category[]): string | null {
  const id = guessCategory(merchant, cats);
  if (id && id !== FALLBACK_CATEGORY_ID && cats.some((c) => c.id === id)) learnRule(merchant, id);
  return id;
}

function safeOwner(): string | undefined {
  try {
    return ownerEmail() || undefined;
  } catch {
    return undefined;
  }
}

// ---- budgets and alerts --------------------------------------------------

/** Posted spending in the category: for the month of `date`, or the whole trip. */
function spentIn(categoryId: string, date: string): number {
  const cat = db.categories.find(categoryId);
  return round2(
    db.transactions
      .all()
      .filter(
        (t) =>
          t.categoryId === categoryId &&
          t.status === 'posted' &&
          (cat?.kind === 'trip' || monthOf(t.date) === monthOf(date)),
      )
      .reduce((s, t) => s + t.amount, 0),
  );
}

/** Sends alert emails for newly crossed levels; returns the short message for the Shortcut. */
function afterSpend(txn: Transaction, before: number): string {
  const cat = db.categories.find(txn.categoryId);
  const name = cat?.name ?? txn.categoryId;
  if (txn.status !== 'posted' || !cat) return `${name}: ${money(txn.amount)} recorded as upcoming.`;
  const after = spentIn(cat.id, txn.date);
  const settings = db.getSettings();
  const levels = crossedLevels(before, after, cat.budget, [settings.alertThreshold, 1]);
  const period = cat.kind === 'trip' ? 'trip' : monthOf(txn.date);
  for (const level of levels) {
    const key = `${period}:${cat.id}:${level}`;
    if (db.sentAlerts.find(key)) continue;
    db.sentAlerts.append([{ key, at: nowIso(), note: `${money(after)} of ${money(cat.budget)}` }]);
    if (settings.emailAlerts) sendAlert(cat, after, level);
  }
  return spendMessage(name, txn.amount, after, cat.budget);
}

function sendAlert(cat: Category, spent: number, level: number): void {
  const pct = Math.round((spent / cat.budget) * 100);
  const subject =
    level >= 1
      ? `Budget: ${cat.name} is over budget (${pct}%)`
      : `Budget: ${cat.name} has reached ${pct}% of its budget`;
  const body =
    `${cat.name}: ${money(spent)} spent of ${money(cat.budget)}` +
    (cat.kind === 'trip' ? ' for this trip.' : ' this month.') +
    `\n${level >= 1 ? 'Over by' : 'Left'}: ${money(Math.abs(cat.budget - spent))}`;
  try {
    MailApp.sendEmail(ownerEmail(), subject, body);
  } catch (e) {
    console.warn('Alert email failed', e);
  }
}

// ---- categories, settings, setup ----------------------------------------

export function saveCategory(input: ApiRequestMap['saveCategory']['category']): Category {
  const existing = input.id ? db.categories.find(input.id) : undefined;
  if (existing) return db.categories.update(existing.id, sanitizeCategory({ ...existing, ...input }));
  const all = db.categories.all();
  const base = input.id ? slugify(input.id) : slugify(input.name);
  let id = base;
  for (let n = 2; all.some((c) => c.id === id); n++) id = `${base}-${n}`;
  const cat = sanitizeCategory({
    id,
    name: input.name,
    budget: input.budget ?? 0,
    kind: input.kind ?? 'monthly',
    fixed: input.fixed ?? false,
    tripStart: input.tripStart,
    tripEnd: input.tripEnd,
    tripActive: input.tripActive ?? false,
    archived: false,
    sortOrder: input.sortOrder ?? all.reduce((m, c) => Math.max(m, c.sortOrder), 0) + 1,
  });
  db.categories.append([cat]);
  return cat;
}

function sanitizeCategory(c: Category): Category {
  return {
    ...c,
    name: c.name.trim(),
    budget: Math.max(0, round2(Number(c.budget) || 0)),
    tripStart: c.kind === 'trip' ? c.tripStart || undefined : undefined,
    tripEnd: c.kind === 'trip' ? c.tripEnd || undefined : undefined,
    tripActive: c.kind === 'trip' ? !!c.tripActive : false,
  };
}

/** Categories are archived, not deleted, so past transactions keep their meaning. */
export function archiveCategory(id: string): void {
  if (id === FALLBACK_CATEGORY_ID) throw new Error('"Other" cannot be removed.');
  db.categories.update(id, { archived: true, tripActive: false });
}

export function seedDefaultCategories(): void {
  DEFAULT_CATEGORIES.forEach((c, i) => {
    if (!db.categories.find(c.id)) db.categories.append([{ ...c, sortOrder: i + 1 }]);
  });
}

export function importSetup(setup: SetupImport): { categories: number; rules: number; transactions: number } {
  let nCats = 0;
  let nRules = 0;
  for (const c of setup.categories ?? []) {
    saveCategory({ ...c, id: c.id ?? slugify(c.name) });
    nCats++;
  }
  for (const r of setup.rules ?? []) {
    if (!db.categories.find(r.categoryId)) continue;
    learnRule(r.pattern, r.categoryId);
    nRules++;
  }
  for (const r of setup.recurring ?? []) {
    if (!db.categories.find(r.categoryId)) continue;
    saveRecurring({ ...r, id: r.id ?? slugify(r.merchant) });
  }
  let nTxns = 0;
  for (const t of setup.transactions ?? []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date) || !Number.isFinite(t.amount) || !db.categories.find(t.categoryId)) continue;
    const r = record({
      date: t.date,
      amount: t.amount,
      merchant: t.merchant,
      categoryId: t.categoryId,
      note: t.note,
      card: t.card,
      source: 'manual',
      externalId: `import:${t.date}:${slugify(t.merchant)}:${round2(t.amount).toFixed(2)}`,
    });
    if (!r.duplicateOf) nTxns++;
  }
  if (setup.settings) db.saveSettings(setup.settings);
  return { categories: nCats, rules: nRules, transactions: nTxns };
}

// ---- recurring card charges ---------------------------------------------

export function saveRecurring(input: ApiRequestMap['saveRecurring']['recurring']): Recurring {
  if (!input.merchant?.trim()) throw new Error('Give the charge a name.');
  if (!(input.amount > 0)) throw new Error('The amount must be more than 0.');
  if (!db.categories.find(input.categoryId)) throw new Error('Unknown category.');
  const item: Recurring = {
    id: input.id || slugify(input.merchant),
    merchant: input.merchant.trim(),
    amount: round2(input.amount),
    categoryId: input.categoryId,
    day: Math.min(31, Math.max(1, Math.round(input.day) || 1)),
    active: input.active ?? true,
  };
  db.recurring.upsert(item);
  addRecurringForMonth();
  return item;
}

export function deleteRecurring(id: string): void {
  db.recurring.remove(id);
  // This month's entry, if still upcoming, goes too; a paid one stays as history.
  db.transactions
    .all()
    .filter((t) => t.externalId?.startsWith(`recurring:${id}:`) && t.status === 'upcoming')
    .forEach((t) => db.transactions.remove(t.id));
}

/** Adds this month's entry for each recurring charge: upcoming until its day, then paid. */
export function addRecurringForMonth(): number {
  const now = today();
  const month = monthOf(now);
  const keys = new Set(db.transactions.all().map((t) => t.externalId ?? ''));
  const due = missingForMonth(db.recurring.all(), month, keys);
  for (const d of due) {
    record({
      date: d.date,
      amount: d.item.amount,
      merchant: d.item.merchant,
      categoryId: d.item.categoryId,
      source: 'recurring',
      status: d.date > now ? 'upcoming' : 'posted',
      externalId: d.key,
    });
  }
  return due.length;
}

// ---- Shortcut and receipts ----------------------------------------------

export function fromShortcut(req: ApiRequestMap['shortcut']): { message: string; txnId: string; duplicate: boolean } {
  const amount = parseMoney(req.amount);
  if (amount === null || amount === 0) throw new Error(`Could not read the amount "${req.amount}".`);
  const r = record({
    date: req.date && /^\d{4}-\d{2}-\d{2}$/.test(req.date) ? req.date : today(),
    amount,
    merchant: (req.merchant || '').trim() || 'Apple Pay purchase',
    card: req.card?.trim() || undefined,
    source: 'shortcut',
  });
  return { message: r.message, txnId: r.txn.id, duplicate: !!r.duplicateOf };
}

export function parseReceiptImage(imageBase64: string, mimeType: string): ReceiptParse {
  const cats = db.categories.all().filter((c) => !c.archived);
  const ai = readReceipt(imageBase64, mimeType, cats);
  const validIds = new Set(cats.map((c) => c.id));
  const rules = db.rules.all();
  const items = ai.items.map((it) => {
    // A learned rule for the store beats the AI for single-category stores.
    const id = validIds.has(it.categoryId) ? it.categoryId : FALLBACK_CATEGORY_ID;
    return { ...it, categoryId: id };
  });
  const storeRule = matchRule(ai.merchant, rules);
  const lines = splitReceipt(
    items.length > 0 ? items : [{ description: ai.merchant, amount: ai.total, categoryId: storeRule?.categoryId ?? FALLBACK_CATEGORY_ID }],
    ai.total,
  );
  return {
    merchant: ai.merchant,
    date: /^\d{4}-\d{2}-\d{2}$/.test(ai.date) ? ai.date : today(),
    total: ai.total,
    lines,
    linesTotal: round2(lines.reduce((s, l) => s + l.amount, 0)),
  };
}
