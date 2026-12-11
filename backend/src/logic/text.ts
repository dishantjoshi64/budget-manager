// Small text helpers shared by parsers and logic. No Apps Script globals here.

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

/** "$1,989.21", "CA$12.50", "12,50 $", "-4.00" -> number, or null. */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? round2(input) : null;
  let s = input.replace(/ /g, ' ').trim();
  const negative = /^-|^\(.*\)$|−/.test(s);
  s = s.replace(/[^\d.,]/g, '');
  if (!s) return null;
  // "12,50" (comma decimal) vs "1,989.21" (comma thousands)
  if (/,\d{2}$/.test(s) && !s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return round2(negative ? -n : n);
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** "Nov 26, 2026", "November 26, 2026", "Dec 1 2026" -> "2026-11-26", or null. */
export function parseHumanDate(input: string): string | null {
  const m = input.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (!m) return null;
  const month = MONTHS[m[1]!.slice(0, m[1]!.toLowerCase().startsWith('sept') ? 4 : 3).toLowerCase()];
  if (!month) return null;
  const day = Number(m[2]);
  if (day < 1 || day > 31) return null;
  return `${m[3]}-${pad2(month)}-${pad2(day)}`;
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** Whole days from a to b (b - a), both "YYYY-MM-DD". */
export function daysBetween(a: string, b: string): number {
  const ms = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) -
    Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  return Math.round(ms / 86_400_000);
}

/**
 * Merchant text used for matching rules: upper case, no accents, no store numbers or
 * punctuation. "STARBUCKS #1234 MONTREAL" -> "STARBUCKS MONTREAL".
 */
export function normalizeMerchant(merchant: string): string {
  return merchant
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[#*]\s*\d+/g, ' ')
    .replace(/\b\d{3,}\b/g, ' ')
    .replace(/[^A-Z0-9&' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lines of a plain-text email, trimmed, without blanks, image tags or table pipes. */
export function cleanLines(body: string): string[] {
  return body
    .replace(/\r/g, '')
    .split('\n')
    .map((l) =>
      l
        .replace(/\[image:[^\]]*\]/gi, '')
        .replace(/^\|+|\|+$/g, '')
        .replace(/ /g, ' ')
        .trim(),
    )
    .filter((l) => l.length > 0 && !/^-{3,}$/.test(l) && !/^\|?[\s|]*$/.test(l));
}

export const MONEY_RE = /^-?\$\s?[\d,]+(?:\.\d{2})?$/;
