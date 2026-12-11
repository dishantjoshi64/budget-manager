// Reads "your bill is ready" emails from providers paid by pre-authorized debit.
// Each provider is one entry in BILL_PARSERS: add more the same way.

import { parseHumanDate, parseMoney } from '../logic/text';

export interface BillNotice {
  provider: string;
  amount: number;
  /** Withdrawal date when the email states it, otherwise the email date. */
  date: string;
  key: string;
}

export interface BillParser {
  provider: string;
  /** Gmail sender address. */
  from: string;
  parse(subject: string, body: string, emailDate: string): BillNotice | null;
}

export const BILL_PARSERS: BillParser[] = [
  {
    provider: 'Rogers',
    from: 'notifications@rci.rogers.com',
    parse(subject, body, emailDate) {
      if (!/bill is (ready|now available)/i.test(`${subject} ${body}`)) return null;
      const amount = parseMoney(body.match(/bill total:\s*\|?\s*(\$[\d,]+\.\d{2})/i)?.[1] ?? null);
      if (amount === null) return null;
      const payDate = parseHumanDate(body.match(/Payment date:\s*\|?\s*([A-Za-z]+\.? \d{1,2},? \d{4})/i)?.[1] ?? '');
      const date = payDate ?? emailDate;
      return { provider: 'Rogers', amount, date, key: `bill:rogers:${date}:${amount.toFixed(2)}` };
    },
  },
  {
    provider: 'Bell',
    from: 'ebill@bell.ca',
    parse(subject, body, emailDate) {
      if (!/e-?bill is ready/i.test(`${subject} ${body}`)) return null;
      const amount = parseMoney(body.match(/Amount due:\s*(\$[\d,]+\.\d{2})/i)?.[1] ?? null);
      if (amount === null) return null;
      return { provider: 'Bell', amount, date: emailDate, key: `bill:bell:${emailDate.slice(0, 7)}:${amount.toFixed(2)}` };
    },
  },
];
