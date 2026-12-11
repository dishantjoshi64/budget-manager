import type { CategorySummary } from '../../../shared/types';
import { app, categoryName, go, reload } from '../app';
import { h, money, monthLabel, shiftMonth } from '../dom';

export function dashboardView(): HTMLElement {
  const d = app.data!;
  const threshold = d.settings.alertThreshold;
  const byId = new Map(d.summaries.map((s) => [s.categoryId, s]));
  const monthly = d.categories.filter((c) => c.kind === 'monthly' && !c.archived);
  const trips = d.categories.filter((c) => c.kind === 'trip' && !c.archived);
  const upcoming = d.transactions.filter((t) => t.status === 'upcoming');
  const totalUpcoming = upcoming.reduce((s, t) => s + t.amount, 0);

  const monthNav = h(
    'div',
    { class: 'month-nav' },
    h('button', { class: 'icon', 'aria-label': 'Previous month', onclick: () => changeMonth(-1) }, '‹'),
    h('h1', null, monthLabel(app.month)),
    h('button', { class: 'icon', 'aria-label': 'Next month', onclick: () => changeMonth(1) }, '›'),
  );

  const total = h(
    'section',
    { class: 'card total' },
    h('div', { class: 'label' }, 'Spent this month'),
    h('div', { class: 'big' }, money(d.totalSpent)),
    d.totalBudget > 0 ? bar(d.totalSpent, d.totalBudget, threshold) : null,
    h(
      'div',
      { class: 'sub' },
      d.totalBudget > 0 ? `of ${money(d.totalBudget)} budgeted · ${money(d.totalBudget - d.totalSpent)} left` : 'No budgets set yet',
      totalUpcoming > 0 ? ` · ${money(totalUpcoming)} upcoming` : '',
    ),
  );

  const rows = monthly
    .map((c) => ({ c, s: byId.get(c.id) }))
    .filter(({ c, s }) => c.budget > 0 || (s && (s.spent || s.upcoming)))
    .map(({ c, s }) => categoryRow(c.id, c.name, s, threshold));

  return h(
    'div',
    null,
    monthNav,
    total,
    trips.length ? h('h2', null, 'Trips') : null,
    trips.map((t) => categoryRow(t.id, t.name, byId.get(t.id), threshold, tripStatus(t))),
    h('h2', null, 'Categories'),
    rows.length ? h('div', { class: 'card list' }, rows) : h('p', { class: 'empty' }, 'Nothing spent yet this month.'),
    upcoming.length
      ? [
          h('h2', null, 'Upcoming'),
          h(
            'div',
            { class: 'card list' },
            upcoming.map((t) =>
              h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', null, t.merchant), h('small', null, `${t.date} · ${categoryName(t.categoryId)}`)), h('strong', null, money(t.amount))),
            ),
          ),
        ]
      : null,
  );
}

function categoryRow(id: string, name: string, s: CategorySummary | undefined, threshold: number, extra = ''): HTMLElement {
  const spent = s?.spent ?? 0;
  const budget = s?.budget ?? 0;
  return h(
    'button',
    { class: 'row cat-row', onclick: () => go('transactions', id) },
    h(
      'div',
      { class: 'grow' },
      h('div', { class: 'cat-head' }, h('span', null, name), h('span', null, budget > 0 ? `${money(spent)} / ${money(budget)}` : money(spent))),
      budget > 0 ? bar(spent, budget, threshold) : null,
      h(
        'small',
        null,
        budget > 0 ? (spent <= budget ? `${money(budget - spent)} left` : `${money(spent - budget)} over`) : 'No budget',
        s?.upcoming ? ` · ${money(s.upcoming)} upcoming` : '',
        extra ? ` · ${extra}` : '',
      ),
    ),
  );
}

function bar(spent: number, budget: number, threshold: number): HTMLElement {
  const ratio = budget > 0 ? spent / budget : 0;
  const level = ratio >= 1 ? 'over' : ratio >= threshold ? 'warn' : 'ok';
  return h('div', { class: `bar ${level}` }, h('div', { style: `width:${Math.min(100, ratio * 100).toFixed(1)}%` }));
}

function tripStatus(t: { tripActive?: boolean; tripStart?: string; tripEnd?: string }): string {
  if (t.tripActive) return 'active now';
  if (t.tripStart) return `${t.tripStart} → ${t.tripEnd ?? 'open'}`;
  return 'not active';
}

function changeMonth(delta: number): void {
  app.month = shiftMonth(app.month, delta);
  void reload();
}
