import './style.css';
import { isConnected } from './api';
import { app, go, reload, type View } from './app';
import { h } from './dom';
import { addView } from './views/add';
import { budgetsView } from './views/budgets';
import { dashboardView } from './views/dashboard';
import { settingsView } from './views/settings';
import { transactionsView } from './views/transactions';

const root = document.getElementById('app')!;

const TABS: Array<[View, string, string]> = [
  ['dashboard', 'Home', '◔'],
  ['transactions', 'Spending', '☰'],
  ['add', 'Add', '+'],
  ['budgets', 'Budgets', '◎'],
  ['settings', 'Settings', '⚙'],
];

function render(): void {
  // Keep focus and scroll stable across re-renders of forms the user is typing in.
  const scroll = window.scrollY;
  let main: HTMLElement;
  if (app.view === 'settings') main = settingsView();
  else if (!isConnected()) main = welcome();
  else if (!app.data) main = h('p', { class: 'empty' }, app.loading ? 'Loading…' : 'Could not load data. Check Settings.');
  else main = { dashboard: dashboardView, transactions: transactionsView, add: addView, budgets: budgetsView }[app.view]();
  root.replaceChildren(
    h('main', { class: app.loading ? 'loading' : '' }, main),
    h(
      'nav',
      { class: 'tabs' },
      TABS.map(([view, label, icon]) =>
        h(
          'button',
          { class: app.view === view ? 'on' : '', 'aria-current': app.view === view ? 'page' : null, onclick: () => go(view) },
          h('span', { class: 'tab-icon', 'aria-hidden': 'true' }, icon),
          h('span', null, label),
        ),
      ),
    ),
  );
  window.scrollTo(0, scroll);
}

function welcome(): HTMLElement {
  return h(
    'div',
    { class: 'card' },
    h('h1', null, 'Welcome'),
    h('p', null, 'Connect this app to your Google Apps Script backend to get started.'),
    h('button', { onclick: () => go('settings') }, 'Open Settings'),
  );
}

app.render = render;
render();
void reload();

// Refresh when coming back to the app (e.g. after an Apple Pay purchase).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && isConnected()) void reload();
});
