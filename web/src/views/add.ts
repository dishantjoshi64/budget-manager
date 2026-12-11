import type { ReceiptParse } from '../../../shared/types';
import { call } from '../api';
import { act, app, categoriesFor, go } from '../app';
import { h, imageToBase64, money, todayLocal, toast } from '../dom';

let mode: 'manual' | 'receipt' = 'manual';
let receipt: ReceiptParse | null = null;
let reading = false;

export function addView(): HTMLElement {
  return h(
    'div',
    null,
    h('h1', null, 'Add spending'),
    h(
      'div',
      { class: 'segmented' },
      h('button', { class: mode === 'manual' ? 'on' : '', onclick: () => ((mode = 'manual'), app.render()) }, 'Manual'),
      h('button', { class: mode === 'receipt' ? 'on' : '', onclick: () => ((mode = 'receipt'), app.render()) }, 'Receipt'),
    ),
    mode === 'manual' ? manualForm() : receiptForm(),
  );
}

function categoryOptions(selected = ''): HTMLOptionElement[] {
  return categoriesFor().map((c) => h('option', { value: c.id, selected: c.id === selected }, c.name));
}

function manualForm(): HTMLElement {
  const amount = h('input', { type: 'number', step: '0.01', inputmode: 'decimal', required: true, placeholder: '0.00' });
  const merchant = h('input', { required: true, placeholder: 'e.g. Costco' });
  const date = h('input', { type: 'date', value: todayLocal() });
  const category = h('select', null, h('option', { value: '' }, 'Automatic'), categoryOptions());
  const note = h('input', { placeholder: 'Optional' });
  const refund = h('input', { type: 'checkbox' });

  const submit = (e: Event) => {
    e.preventDefault();
    const value = Number(amount.value);
    if (!value || !merchant.value.trim()) return toast('Enter an amount and a merchant.', 'error');
    void act(async () => {
      const r = await call('addTransaction', {
        txn: {
          amount: refund.checked ? -Math.abs(value) : Math.abs(value),
          merchant: merchant.value.trim(),
          date: date.value || todayLocal(),
          categoryId: category.value || undefined,
          note: note.value || undefined,
          source: 'manual',
        },
      });
      toast(r.message);
      if (date.value.slice(0, 7) !== app.month) app.month = date.value.slice(0, 7);
      go('dashboard');
    });
  };

  return h(
    'form',
    { class: 'card form', onsubmit: submit },
    h('div', { class: 'two' }, h('label', null, 'Amount', amount), h('label', null, 'Date', date)),
    h('label', null, 'Merchant', merchant),
    h('label', null, 'Category', category),
    h('label', null, 'Note', note),
    h('label', { class: 'check' }, refund, 'This is a refund'),
    h('button', { type: 'submit' }, 'Add'),
  );
}

function receiptForm(): HTMLElement {
  const file = h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Receipt photo' });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    reading = true;
    receipt = null;
    app.render();
    try {
      const img = await imageToBase64(f);
      receipt = await call('parseReceipt', { imageBase64: img.data, mimeType: img.mimeType });
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      reading = false;
      app.render();
    }
  });

  if (reading) return h('div', { class: 'card' }, h('p', null, 'Reading the receipt… this takes a few seconds.'));
  if (!receipt)
    return h(
      'div',
      { class: 'card form' },
      h('p', null, 'Take or choose a photo of a receipt. It will be split by category; you can adjust before saving.'),
      h('label', { class: 'file' }, 'Choose photo', file),
    );
  return receiptReview(receipt);
}

function receiptReview(r: ReceiptParse): HTMLElement {
  const merchant = h('input', { value: r.merchant });
  const date = h('input', { type: 'date', value: r.date });
  const lines = r.lines.map((l) => ({
    amount: h('input', { type: 'number', step: '0.01', inputmode: 'decimal', value: l.amount.toFixed(2) }),
    category: h('select', null, categoryOptions(l.categoryId)),
    description: l.description,
  }));
  const save = () => {
    const txns = lines
      .map((l) => ({
        amount: Number(l.amount.value),
        categoryId: l.category.value,
        merchant: merchant.value.trim() || 'Receipt',
        date: date.value || todayLocal(),
        note: l.description || undefined,
        source: 'receipt' as const,
        splitGroup: `r${Date.now()}`,
      }))
      .filter((t) => t.amount);
    void act(async () => {
      await call('addTransactions', { txns });
      receipt = null;
      go('dashboard');
    }, `Saved ${txns.length} line${txns.length === 1 ? '' : 's'}.`);
  };
  return h(
    'div',
    { class: 'card form' },
    h('div', { class: 'two' }, h('label', null, 'Store', merchant), h('label', null, 'Date', date)),
    h('p', { class: 'muted' }, `Receipt total ${money(r.total)}. Tax is shared across the lines.`),
    lines.map((l) =>
      h('div', { class: 'receipt-line' }, h('small', null, l.description), h('div', { class: 'two' }, l.category, l.amount)),
    ),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'secondary', onclick: () => ((receipt = null), app.render()) }, 'Discard'),
      h('button', { onclick: save }, 'Save'),
    ),
  );
}
