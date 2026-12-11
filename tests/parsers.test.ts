import { describe, expect, it } from 'vitest';
import { parseChexyEmail } from '../backend/src/parsers/chexy';
import { BILL_PARSERS } from '../backend/src/parsers/bills';
import { READY_DIRECT, READY_FORWARDED_STYLE, UPCOMING } from './fixtures/chexy';

describe('Chexy parser', () => {
  it('reads a "ready for withdrawal" email', () => {
    const r = parseChexyEmail('Payment Ready for Withdrawal', READY_DIRECT);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payment).toMatchObject({
      kind: 'charged',
      payee: 'ACME PROPERTY LP',
      payeeDate: '2027-01-01',
      cardDate: '2026-12-27',
      paymentAmount: 1200,
      fee: 21,
      total: 1221,
      card: 'TD 1234',
    });
  });

  it('reads the inline layout (image tags, amounts on the label line)', () => {
    const r = parseChexyEmail('Payment Ready for Withdrawal', READY_FORWARDED_STYLE);
    expect(r.ok && r.payment).toMatchObject({
      kind: 'charged',
      payee: 'EXAMPLE INSURANCE CO',
      payeeDate: '2026-12-03',
      cardDate: '2026-11-30',
      total: 81.4,
      fee: 1.4,
      card: 'MBNA 5678',
    });
  });

  it('reads an upcoming charge and gives it the same key as the charged email', () => {
    const up = parseChexyEmail('Your card will be charged in 3 days', UPCOMING);
    const done = parseChexyEmail('Payment Ready for Withdrawal', READY_FORWARDED_STYLE);
    expect(up.ok && up.payment.kind).toBe('upcoming');
    expect(up.ok && up.payment.payee).toBe('EXAMPLE INSURANCE CO');
    expect(up.ok && done.ok && up.payment.key === done.payment.key).toBe(true);
  });

  it('never reads past "PAD details"', () => {
    const r = parseChexyEmail('Payment Ready for Withdrawal', READY_DIRECT);
    expect(JSON.stringify(r)).not.toContain('999999999999');
  });

  it('skips other Chexy emails', () => {
    expect(parseChexyEmail('Welcome to Chexy', 'Thanks for joining').ok).toBe(false);
  });
});

describe('bill parsers', () => {
  const rogers = BILL_PARSERS.find((p) => p.provider === 'Rogers')!;
  const bell = BILL_PARSERS.find((p) => p.provider === 'Bell')!;

  it('reads a Rogers bill with its withdrawal date', () => {
    const body =
      '| Your bill total: | $50.00 (including $5.75 HST) |\n| Current bill: | $50.00 |\n| Payment date: | January 9, 2027 |';
    expect(rogers.parse('Jane, your bill is ready', body, '2026-12-30')).toMatchObject({
      amount: 50,
      date: '2027-01-09',
    });
  });

  it('reads a Bell e-bill', () => {
    const body = 'Your e-bill is ready\n\nAccount summary\n\nAccount: 000000000\n\nAmount due: $45.10\n';
    expect(bell.parse('Your Bell e-Bill is ready', body, '2026-12-26')).toMatchObject({
      amount: 45.1,
      date: '2026-12-26',
    });
  });

  it('ignores other Bell emails', () => {
    expect(bell.parse('Confirmation - Pre-authorized payments active', 'Your payments are set up', '2026-12-01')).toBeNull();
  });
});
