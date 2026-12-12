// Readers for store receipt emails. Each one knows one sender's format.
// Add a store by adding an entry to RECEIPT_PARSERS.

import { parseMoney, round2 } from '../logic/text';

export interface ReceiptEmail {
  merchant: string;
  /** Positive for a purchase. Refunds are described by refundOfKey instead. */
  amount: number;
  date: string;
  card?: string;
  /** Stable id for this purchase, so it is recorded once. */
  key: string;
  /** Likely category id; learned rules and trips still win. */
  categoryHint?: string;
  /** Set on a refund: the key of the purchase being refunded. */
  refundOfKey?: string;
  note?: string;
}

export interface ReceiptParser {
  name: string;
  from: string;
  parse(subject: string, body: string, emailDate: string): ReceiptEmail | null;
}

export const RECEIPT_PARSERS: ReceiptParser[] = [
  {
    name: 'Esso and Mobil app',
    from: 'noreply@essoandmobil.ca',
    parse(_subject, body, emailDate) {
      const amount = parseMoney(body.match(/Amount \/ Montant approuv[ée]:\s*(\$[\d,]+\.\d{2})/i)?.[1] ?? null);
      if (amount === null) return null;
      const date = body.match(/DATE:\s*(\d{4}-\d{2}-\d{2})/)?.[1] ?? emailDate;
      const auth = body.match(/Authorization \/ Autorisation:\s*(\w+)/i)?.[1] ?? '';
      const last4 = body.match(/Card Number \/ Num[ée]ro de la carte:\s*\.*(\d{4})/i)?.[1];
      const brand = body.match(/Payment Card \/ Carte de paiement:\s*([A-Za-z ]+?)\s+Card Number/i)?.[1]?.trim();
      return {
        merchant: 'Esso',
        amount,
        date,
        card: last4 ? `${brand ?? 'Card'} ${last4}` : undefined,
        key: `receipt:esso:${date}:${auth || amount.toFixed(2)}`,
        categoryHint: 'gasoline',
      };
    },
  },
  {
    name: 'SkipTheDishes',
    from: 'orders@skipthedishes.com',
    parse(_subject, body, emailDate) {
      if (!/your receipt|order placed/i.test(body)) return null;
      const amount = parseMoney(body.match(/Total \(CAD\)\s*\|?\s*(\$[\d,]+\.\d{2})/i)?.[1] ?? null);
      if (amount === null) return null;
      const order = body.match(/ORDER #\s*(\d+)/i)?.[1] ?? '';
      const place = body.match(/placed with (.+?) for (?:pickup|delivery)/i)?.[1]?.trim();
      return {
        merchant: place ? `${place} (Skip)` : 'SkipTheDishes',
        amount,
        date: emailDate,
        key: `receipt:skip:${order || `${emailDate}:${amount.toFixed(2)}`}`,
        categoryHint: 'eating-out',
      };
    },
  },
  {
    name: 'Roots online orders',
    from: 'no-reply@orders.roots.com',
    parse(subject, body, emailDate) {
      const order = body.match(/ORDER NUMBER:\s*(\d+)/i)?.[1];
      if (!order) return null;
      const key = `receipt:roots:${order}`;
      if (/return/i.test(subject) || /was returned/i.test(body)) {
        // The return email has no amount; the purchase being refunded is looked up by its key.
        return { merchant: 'Roots', amount: 0, date: emailDate, key: `${key}:return:${emailDate}`, refundOfKey: key };
      }
      if (!/order is confirmed/i.test(`${subject} ${body}`)) return null;
      const amount = parseMoney(body.match(/TOTAL\s+([\d,]+\.\d{2})\s*CAD/)?.[1] ?? null);
      if (amount === null) return null;
      return { merchant: 'Roots', amount: round2(amount), date: emailDate, key, categoryHint: 'shopping' };
    },
  },
];
