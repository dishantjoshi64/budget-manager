// Checks Gmail for payment emails and records them. Runs every 15 minutes (see setup()).

import { parseChexyEmail } from '../parsers/chexy';
import { BILL_PARSERS } from '../parsers/bills';
import { RECEIPT_PARSERS, type ReceiptEmail } from '../parsers/receipts';
import { round2 } from '../logic/text';
import { readReceiptEmail } from './gemini';
import { formatDate, getProp, nowIso, today } from './config';
import * as db from './db';
import { post, record } from './service';

const CHEXY_FROM = 'notifications@chexy.co';

export function syncEmail(): { processed: number; recorded: number; skipped: string[] } {
  const extraSenders = db
    .getSettings()
    .receiptSenders.split(/[\s,;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[^@\s]+@[^@\s]+$/.test(s));
  const senders = [CHEXY_FROM, ...BILL_PARSERS.map((p) => p.from), ...RECEIPT_PARSERS.map((p) => p.from), ...extraSenders];
  const setupAt = Number(getProp('SETUP_AT') || 0);
  // Gmail's after: accepts unix seconds; newer_than keeps each run cheap.
  const query = `from:(${senders.join(' OR ')}) newer_than:30d${setupAt ? ` after:${setupAt}` : ''}`;
  const done = new Set(db.processedEmails.all().map((r) => r.key));

  let processed = 0;
  let recorded = 0;
  const skipped: string[] = [];

  const threads = GmailApp.search(query, 0, 50);
  const messages = threads
    .flatMap((t) => t.getMessages())
    .filter((m) => !done.has(m.getId()))
    .sort((a, b) => a.getDate().getTime() - b.getDate().getTime());

  for (const msg of messages) {
    const from = msg.getFrom().toLowerCase();
    const subject = msg.getSubject();
    const body = msg.getPlainBody();
    const emailDate = formatDate(msg.getDate() as unknown as Date);
    let note: string;

    try {
      if (from.includes(CHEXY_FROM)) note = handleChexy(subject, body);
      else {
        const bill = BILL_PARSERS.find((p) => from.includes(p.from));
        const receipt = RECEIPT_PARSERS.find((p) => from.includes(p.from));
        if (bill) note = handleBill(bill.parse(subject, body, emailDate), bill.provider);
        else if (receipt) note = handleReceipt(receipt.parse(subject, body, emailDate), receipt.name);
        else if (extraSenders.some((s) => from.includes(s))) note = handleReceipt(aiReceipt(subject, body, emailDate, from), from);
        else note = 'unknown sender';
      }
    } catch (e) {
      note = `error: ${(e as Error).message}`;
    }
    if (note.startsWith('recorded') || note.startsWith('posted')) recorded++;
    else skipped.push(`${subject}: ${note}`);
    db.processedEmails.append([{ key: msg.getId(), at: nowIso(), note: `${subject} -> ${note}`.slice(0, 300) }]);
    processed++;
  }
  return { processed, recorded, skipped };
}

function handleChexy(subject: string, body: string): string {
  const r = parseChexyEmail(subject, body);
  if (!r.ok) return `skipped (${r.reason})`;
  const p = r.payment;
  const existing = db.transactions.all().find((t) => t.externalId === p.key);

  if (p.kind === 'upcoming') {
    if (existing) return 'already known';
    record({
      date: p.payeeDate,
      amount: p.total,
      merchant: p.payee,
      card: p.card ?? undefined,
      source: 'chexy',
      status: 'upcoming',
      externalId: p.key,
      note: feeNote(p.fee),
    });
    return 'recorded as upcoming';
  }

  if (existing) {
    if (existing.status === 'posted') return 'already posted';
    post(existing.id, { amount: p.total, card: p.card ?? existing.card, date: p.payeeDate });
    return 'posted (was upcoming)';
  }
  record({
    date: p.payeeDate,
    amount: p.total,
    merchant: p.payee,
    card: p.card ?? undefined,
    source: 'chexy',
    externalId: p.key,
    note: feeNote(p.fee),
  });
  return 'recorded';
}

function handleReceipt(r: ReceiptEmail | null, source: string): string {
  if (!r) return `skipped (not a ${source} receipt)`;
  const all = db.transactions.all();
  if (all.some((t) => t.externalId === r.key)) return 'already known';

  if (r.refundOfKey) {
    const original = all.find((t) => t.externalId === r.refundOfKey);
    if (!original) return 'skipped (refund of a purchase the app never recorded; add it by hand if needed)';
    record({
      date: r.date,
      amount: -Math.abs(original.amount),
      merchant: original.merchant,
      categoryId: original.categoryId,
      card: original.card,
      source: 'receipt-email',
      externalId: r.key,
      note: 'Refund (full order assumed; edit if partial)',
    });
    return 'recorded (refund)';
  }
  record({
    date: r.date,
    amount: r.amount,
    merchant: r.merchant,
    card: r.card,
    categoryHint: r.categoryHint,
    source: 'receipt-email',
    externalId: r.key,
    note: r.note,
  });
  return 'recorded';
}

/** Receipt from a sender listed in Settings, read by Gemini. */
function aiReceipt(subject: string, body: string, emailDate: string, from: string): ReceiptEmail | null {
  const ai = readReceiptEmail(subject, body);
  if (!ai || !ai.isPurchaseReceipt || !(ai.total > 0)) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(ai.date) ? ai.date : emailDate;
  const amount = round2(ai.isRefund ? -ai.total : ai.total);
  const merchant = ai.merchant || from;
  return { merchant, amount, date, key: `receipt:ai:${from}:${date}:${amount.toFixed(2)}` };
}

function feeNote(fee: number): string | undefined {
  return fee > 0 ? `Includes $${fee.toFixed(2)} Chexy fee` : undefined;
}

function handleBill(notice: ReturnType<(typeof BILL_PARSERS)[number]['parse']>, provider: string): string {
  if (!notice) return `skipped (not a ${provider} bill)`;
  if (db.transactions.all().some((t) => t.externalId === notice.key)) return 'already known';
  record({
    date: notice.date,
    amount: notice.amount,
    merchant: notice.provider,
    source: 'bill-email',
    status: notice.date > today() ? 'upcoming' : 'posted',
    externalId: notice.key,
  });
  return 'recorded';
}

/** Daily: bills and recurring charges whose date has arrived become real spending. */
export function postDueBills(): number {
  const t = today();
  const due = db.transactions
    .all()
    .filter((x) => (x.source === 'bill-email' || x.source === 'recurring') && x.status === 'upcoming' && x.date <= t);
  due.forEach((x) => post(x.id, {}));
  return due.length;
}
