import type { Transaction } from '../../../shared/types';
import { call } from '../api';
import { act, app, categoriesFor, categoryName } from '../app';
import { h, money, monthLabel, shortDate } from '../dom';

const SOURCE_LABEL: Record<Transaction['source'], string> = {
  chexy: 'Chexy',
  'bill-email': 'Bill email',
  'receipt-email': 'Email receipt',
  shortcut: 'Apple Pay',
  manual: 'Manual',
  receipt: 'Receipt',
  recurring: 'Monthly charge',
};

let openId: string | null = null;

export function transactionsView(): HTMLElement {
  const d = app.data!;
  const list = d.transactions.filter((t) => !app.filter || t.categoryId === app.filter);
  const filterSelect = h(
    'select',
    {
      'aria-label': 'Filter by category',
      onchange: (e: Event) => {
        app.filter = (e.target as HTMLSelectElement).value;
        app.render();
      },
    },
    h('option', { value: '' }, 'All categories'),
    categoriesFor(undefined, true).map((c) => h('option', { value: c.id, selected: c.id === app.filter }, c.name)),
  );
  const total = list.filter((t) => t.status === 'posted').reduce((s, t) => s + t.amount, 0);

  return h(
    'div',
    null,
    h('h1', null, 'Transactions'),
    h('div', { class: 'toolbar' }, filterSelect, h('span', { class: 'muted' }, `${monthLabel(app.month)} · ${money(total)}`)),
    list.length === 0
      ? h('p', { class: 'empty' }, 'No transactions.')
      : h('div', { class: 'card list' }, list.map((t) => (t.id === openId ? editor(t) : row(t)))),
  );
}

function row(t: Transaction): HTMLElement {
  return h(
    'div',
    { class: 'row txn' },
    h(
      'button',
      { class: 'grow plain', onclick: () => ((openId = t.id), app.render()) },
      h('div', null, t.merchant),
      h(
        'small',
        null,
        `${shortDate(t.date)} · ${SOURCE_LABEL[t.source]}`,
        t.card ? ` · ${t.card}` : '',
        t.status === 'upcoming' ? ' · upcoming' : '',
      ),
    ),
    h(
      'div',
      { class: 'right' },
      h('strong', { class: t.amount < 0 ? 'refund' : '' }, money(t.amount)),
      categorySelect(t),
    ),
  );
}

/** Changing the category here also teaches the app (a rule) for this merchant. */
function categorySelect(t: Transaction): HTMLSelectElement {
  return h(
    'select',
    {
      class: 'chip',
      'aria-label': 'Category',
      onchange: (e: Event) => {
        const categoryId = (e.target as HTMLSelectElement).value;
        const isMonthly = categoriesFor('monthly').some((c) => c.id === categoryId);
        void act(
          () => call('updateTransaction', { id: t.id, patch: { categoryId }, learnRule: true }),
          isMonthly ? `Saved. Future "${t.merchant}" purchases will go to ${categoryName(categoryId)}.` : 'Saved.',
        );
      },
    },
    categoriesFor().map((c) => h('option', { value: c.id, selected: c.id === t.categoryId }, c.name)),
    // keep an archived category visible if this transaction still uses it
    categoriesFor().some((c) => c.id === t.categoryId) ? null : h('option', { value: t.categoryId, selected: true }, categoryName(t.categoryId)),
  );
}

function editor(t: Transaction): HTMLElement {
  const merchant = h('input', { value: t.merchant, 'aria-label': 'Merchant' });
  const amount = h('input', { type: 'number', step: '0.01', inputmode: 'decimal', value: t.amount, 'aria-label': 'Amount' });
  const date = h('input', { type: 'date', value: t.date, 'aria-label': 'Date' });
  const note = h('input', { value: t.note ?? '', placeholder: 'Note', 'aria-label': 'Note' });
  const save = () =>
    act(async () => {
      await call('updateTransaction', {
        id: t.id,
        patch: { merchant: merchant.value, amount: Number(amount.value), date: date.value, note: note.value || undefined },
      });
      openId = null;
    }, 'Saved.');
  const remove = () => {
    if (!confirm(`Delete ${t.merchant} ${money(t.amount)}?`)) return;
    void act(async () => {
      await call('deleteTransaction', { id: t.id });
      openId = null;
    }, 'Deleted.');
  };
  return h(
    'div',
    { class: 'row editor' },
    h(
      'div',
      { class: 'form grow' },
      h('label', null, 'Merchant', merchant),
      h('div', { class: 'two' }, h('label', null, 'Amount', amount), h('label', null, 'Date', date)),
      h('label', null, 'Note', note),
      t.status === 'upcoming'
        ? h('button', { class: 'secondary', onclick: () => act(() => call('updateTransaction', { id: t.id, patch: { status: 'posted' } }), 'Marked as paid.') }, 'Mark as paid')
        : null,
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'danger', onclick: remove }, 'Delete'),
        h('button', { class: 'secondary', onclick: closeEditor }, 'Cancel'),
        h('button', { onclick: () => void save() }, 'Save'),
      ),
    ),
  );
}

function closeEditor(): void {
  openId = null;
  app.render();
}
