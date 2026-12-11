// Reads Chexy notification emails (sender notifications@chexy.co).
//
// Two kinds matter:
//  - "Your card will be charged in 3 days"  -> an upcoming payment
//  - "Payment Ready for Withdrawal"         -> the payment happened
// Both carry the payee, the payee's withdrawal date, the card and the summary
// (payment amount, processing fee, total). The PAD details section (bank account
// numbers) is never read.

import { cleanLines, MONEY_RE, parseHumanDate, parseMoney, normalizeMerchant } from '../logic/text';

export type ChexyKind = 'upcoming' | 'charged';

export interface ChexyPayment {
  kind: ChexyKind;
  payee: string;
  /** Date the payee withdraws the money (rent due date etc.). Used as the transaction date. */
  payeeDate: string;
  /** Date Chexy charges (or charged) the card. */
  cardDate: string | null;
  paymentAmount: number;
  fee: number;
  /** Payment + fee: what the card is charged; this is what gets budgeted. */
  total: number;
  /** e.g. "TD 1234" */
  card: string | null;
  /** Same for the upcoming and the charged email of one payment. */
  key: string;
}

export type ChexyResult = { ok: true; payment: ChexyPayment } | { ok: false; reason: string };

export function parseChexyEmail(subject: string, body: string): ChexyResult {
  const kind = detectKind(subject, body);
  if (!kind) return { ok: false, reason: `Not a payment email: "${subject}"` };

  // Ignore everything from "PAD details" on: account numbers live there.
  // (The heading on its own line, not the "your Chexy PAD details below" sentence.)
  const padIdx = body.search(/^[\s|*-]*PAD details[\s|*]*$/im);
  const lines = cleanLines(padIdx >= 0 ? body.slice(0, padIdx) : body);
  const joined = lines.join('\n');

  const activityIdx = lines.findIndex((l) => /^Activity$/i.test(l));
  if (activityIdx < 0) return { ok: false, reason: 'No "Activity" section found' };

  // Walk back from "Activity": [date line], money line, ["Pre-authorized debit"], payee.
  let i = activityIdx - 1;
  let payeeDate: string | null = null;
  while (i >= 0 && !payeeDate) {
    payeeDate = parseHumanDate(lines[i]!);
    i--;
    if (activityIdx - i > 3) break;
  }
  if (!payeeDate) return { ok: false, reason: 'Payee date not found' };
  while (i >= 0 && (MONEY_RE.test(lines[i]!) || /^Pre-authorized debit$/i.test(lines[i]!))) i--;
  const payee = i >= 0 ? lines[i]! : '';
  if (!payee || /can.t be changed|withdraw|review the details/i.test(payee)) {
    return { ok: false, reason: 'Payee not found' };
  }

  // Card: first line after "Activity" with bullet dots and 4 digits.
  let card: string | null = null;
  let cardDate: string | null = null;
  for (let j = activityIdx + 1; j < lines.length && j < activityIdx + 8; j++) {
    const m = lines[j]!.match(/(\S+)\s*[•·*]{2,}\s*(\d{4})\b/);
    if (m) {
      card = `${m[1]} ${m[2]}`;
      for (let k = j + 1; k < lines.length && k < j + 5; k++) {
        cardDate = parseHumanDate(lines[k]!);
        if (cardDate) break;
      }
      break;
    }
  }

  const paymentAmount = moneyAfter(joined, /Payment amount/i);
  const fee = moneyAfter(joined, /Processing fee/i) ?? 0;
  const total = moneyAfter(joined, /\bTotal\b/i) ?? (paymentAmount !== null ? paymentAmount + fee : null);
  if (paymentAmount === null || total === null) return { ok: false, reason: 'Amounts not found' };

  return {
    ok: true,
    payment: {
      kind,
      payee,
      payeeDate,
      cardDate,
      paymentAmount,
      fee,
      total,
      card,
      key: `chexy:${normalizeMerchant(payee)}:${payeeDate}:${paymentAmount.toFixed(2)}`,
    },
  };
}

function detectKind(subject: string, body: string): ChexyKind | null {
  const s = `${subject}\n${body.slice(0, 600)}`;
  if (/ready for withdrawal/i.test(s)) return 'charged';
  if (/will be charged|card charge in/i.test(s)) return 'upcoming';
  return null;
}

/** First amount after a label, on the same line or the next one. */
function moneyAfter(text: string, label: RegExp): number | null {
  const re = new RegExp(`${label.source}\\s*:?\\s*\\n?\\s*(-?\\$\\s?[\\d,]+(?:\\.\\d{2})?)`, 'i');
  const m = text.match(re);
  return m ? parseMoney(m[1]!) : null;
}
