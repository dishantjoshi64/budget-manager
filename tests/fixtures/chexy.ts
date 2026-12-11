// Synthetic Chexy emails in the two plain-text layouts Gmail produces.
// Names, amounts and all numbers here are made up.

export const READY_DIRECT = `--------------------
Ready for withdrawal
--------------------

Your card has been charged. ACME PROPERTY LP can now withdraw
the funds using your Chexy PAD details below. The withdrawal happens on their
schedule, and the funds stay available until they take them.



ACME PROPERTY LP

$1,200.00

Jan 1, 2027

--------
Activity
--------



Visa

Jane TD ••• 1234

Card charged

$1,221.00

Dec 27, 2026



Pre-authorized debit

Ready for withdrawal

$1,200.00

Jan 1, 2027

-------
Summary
-------

Payment amount
$1,200.00

Processing fee

$21.00



Total
$1,221.00

Make sure ACME PROPERTY LP uses these details to withdraw the
funds from your Chexy account.

-----------
PAD details
-----------

Account

999999999999

Transit

00000
`;

export const READY_FORWARDED_STYLE = `Ready for withdrawal
Your card has been charged. EXAMPLE INSURANCE CO can now withdraw the funds using your Chexy PAD details below.

EXAMPLE INSURANCE CO
$80.00
[image: Recurring] Dec 3, 2026
Activity

[image: Mastercard]
Jane MBNA •••• 5678
Card charged
$81.40
Nov 30, 2026

Pre-authorized debit
Ready for withdrawal
$80.00
Dec 3, 2026
Summary

Payment amount $80.00
Processing fee $1.40

Total $81.40
PAD details

Account
999999999999
`;

export const UPCOMING = `---------------------
Card charge in 3 days
---------------------

Your card will be charged for this payment, so review the details below. Once it’s charged, this payment can’t be changed.



EXAMPLE INSURANCE CO

Pre-authorized debit

$80.00

Recurring Dec 3, 2026

--------
Activity
--------



Jane MBNA •••• 5678

In 3 days

$81.40

Nov 30, 2026

-------
Summary
-------

Payment amount
$80.00

Processing fee

$1.40

Total
$81.40
`;
