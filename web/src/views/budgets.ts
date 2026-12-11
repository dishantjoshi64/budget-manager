import type { Category, Recurring } from '../../../shared/types';
import { call } from '../api';
import { act, app, categoriesFor, categoryName } from '../app';
import { h, money, todayLocal, toast } from '../dom';

export function budgetsView(): HTMLElement {
  const monthly = categoriesFor('monthly');
  const trips = categoriesFor('trip');
  const total = monthly.reduce((s, c) => s + c.budget, 0);

  return h(
    'div',
    null,
    h('h1', null, 'Budgets'),
    h('p', { class: 'muted' }, `Monthly total ${money(total)}. Budgets reset on the 1st; nothing carries over.`),
    h('div', { class: 'card list' }, monthly.map(budgetRow)),
    newCategoryForm(),
    h('h2', null, 'Monthly card charges'),
    h('p', { class: 'muted' }, 'Bills charged to a card each month with no email or Apple Pay tap. Each month they show as upcoming, then count on their day.'),
    app.data!.recurring.length ? h('div', { class: 'card list' }, app.data!.recurring.map(recurringRow)) : null,
    newRecurringForm(),
    h('h2', null, 'Trips'),
    h('p', { class: 'muted' }, 'While a trip is on, new spending goes to it instead of your monthly categories (bills like rent stay where they are).'),
    trips.length ? h('div', { class: 'card list' }, trips.map(tripRow)) : null,
    newTripForm(),
  );
}

function budgetRow(c: Category): HTMLElement {
  const input = h('input', { type: 'number', step: '1', inputmode: 'decimal', value: c.budget || '', placeholder: 'No limit', class: 'budget' });
  const save = () => {
    const budget = Number(input.value) || 0;
    if (budget === c.budget) return;
    void act(() => call('saveCategory', { category: { ...c, budget } }), `${c.name}: ${budget ? money(budget) : 'no limit'}`);
  };
  input.addEventListener('change', save);
  const remove = () => {
    if (!confirm(`Remove "${c.name}"? Past transactions keep it.`)) return;
    void act(() => call('deleteCategory', { id: c.id }), 'Removed.');
  };
  return h(
    'div',
    { class: 'row' },
    h('div', { class: 'grow' }, h('div', null, c.name), c.fixed ? h('small', null, 'Bill (not moved to trips)') : null),
    input,
    c.id === 'other' ? null : h('button', { class: 'icon', 'aria-label': `Remove ${c.name}`, onclick: remove }, '×'),
  );
}

function newCategoryForm(): HTMLElement {
  const name = h('input', { placeholder: 'New category', required: true });
  const budget = h('input', { type: 'number', inputmode: 'decimal', placeholder: 'Budget' });
  const fixed = h('input', { type: 'checkbox' });
  return h(
    'form',
    {
      class: 'card form',
      onsubmit: (e: Event) => {
        e.preventDefault();
        if (!name.value.trim()) return;
        void act(
          () => call('saveCategory', { category: { name: name.value.trim(), budget: Number(budget.value) || 0, kind: 'monthly', fixed: fixed.checked } }),
          'Category added.',
        );
      },
    },
    h('div', { class: 'two' }, name, budget),
    h('label', { class: 'check' }, fixed, 'Fixed bill (keep it out of trips)'),
    h('button', { type: 'submit', class: 'secondary' }, 'Add category'),
  );
}

function tripRow(t: Category): HTMLElement {
  const spent = app.data?.summaries.find((s) => s.categoryId === t.id)?.spent ?? 0;
  const on = !!t.tripActive || (!!t.tripStart && t.tripStart <= todayLocal() && (!t.tripEnd || todayLocal() <= t.tripEnd));
  const toggle = () =>
    act(
      () =>
        call('saveCategory', {
          category: on
            ? { ...t, tripActive: false, tripEnd: t.tripStart && t.tripStart <= todayLocal() ? todayLocal() : t.tripEnd }
            : { ...t, tripActive: true },
        }),
      on ? 'Trip ended.' : 'Trip started.',
    );
  return h(
    'div',
    { class: 'row' },
    h(
      'div',
      { class: 'grow' },
      h('div', null, t.name, on ? h('span', { class: 'pill' }, 'ON') : null),
      h('small', null, `${money(spent)}${t.budget ? ` of ${money(t.budget)}` : ''}`, t.tripStart ? ` · ${t.tripStart} → ${t.tripEnd ?? 'open'}` : ''),
    ),
    h('button', { class: 'secondary small', onclick: () => void toggle() }, on ? 'End' : 'Start'),
    h(
      'button',
      {
        class: 'icon',
        'aria-label': `Remove ${t.name}`,
        onclick: () => confirm(`Remove trip "${t.name}"? Its transactions are kept.`) && void act(() => call('deleteCategory', { id: t.id }), 'Removed.'),
      },
      '×',
    ),
  );
}

function newTripForm(): HTMLElement {
  const name = h('input', { placeholder: 'Trip name, e.g. Mexico', required: true });
  const budget = h('input', { type: 'number', inputmode: 'decimal', placeholder: 'Trip budget' });
  const start = h('input', { type: 'date', value: todayLocal() });
  const end = h('input', { type: 'date' });
  return h(
    'form',
    {
      class: 'card form',
      onsubmit: (e: Event) => {
        e.preventDefault();
        if (!name.value.trim()) return;
        if (end.value && end.value < start.value) return toast('The end date is before the start.', 'error');
        void act(
          () =>
            call('saveCategory', {
              category: {
                name: name.value.trim(),
                kind: 'trip',
                budget: Number(budget.value) || 0,
                tripStart: start.value || undefined,
                tripEnd: end.value || undefined,
              },
            }),
          'Trip added.',
        );
      },
    },
    h('div', { class: 'two' }, name, budget),
    h('div', { class: 'two' }, h('label', null, 'From', start), h('label', null, 'To (optional)', end)),
    h('button', { type: 'submit', class: 'secondary' }, 'Add trip'),
  );
}

function recurringRow(r: Recurring): HTMLElement {
  return h(
    'div',
    { class: 'row' },
    h('div', { class: 'grow' }, h('div', null, r.merchant), h('small', null, `${money(r.amount)} on day ${r.day} · ${categoryName(r.categoryId)}`)),
    h(
      'button',
      {
        class: 'icon',
        'aria-label': `Remove ${r.merchant}`,
        onclick: () => confirm(`Stop adding "${r.merchant}" each month?`) && void act(() => call('deleteRecurring', { id: r.id }), 'Removed.'),
      },
      '×',
    ),
  );
}

function newRecurringForm(): HTMLElement {
  const name = h('input', { placeholder: "Name, e.g. Rogers (wife's phone)", required: true });
  const amount = h('input', { type: 'number', step: '0.01', inputmode: 'decimal', placeholder: 'Amount', required: true });
  const day = h('input', { type: 'number', min: '1', max: '31', inputmode: 'numeric', placeholder: 'Day of month', required: true });
  const category = h('select', null, categoriesFor('monthly').map((c) => h('option', { value: c.id }, c.name)));
  return h(
    'form',
    {
      class: 'card form',
      onsubmit: (e: Event) => {
        e.preventDefault();
        const d = Number(day.value);
        if (!name.value.trim() || !(Number(amount.value) > 0) || !(d >= 1 && d <= 31)) return toast('Fill in a name, an amount and a day from 1 to 31.', 'error');
        void act(
          () => call('saveRecurring', { recurring: { merchant: name.value.trim(), amount: Number(amount.value), day: d, categoryId: category.value } }),
          'Monthly charge added.',
        );
      },
    },
    h('label', null, 'Name', name),
    h('div', { class: 'two' }, h('label', null, 'Amount', amount), h('label', null, 'Day of month', day)),
    h('label', null, 'Category', category),
    h('button', { type: 'submit', class: 'secondary' }, 'Add monthly charge'),
  );
}
