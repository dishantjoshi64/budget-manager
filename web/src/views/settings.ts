import type { SetupImport } from '../../../shared/types';
import { call, getConnection, isConnected, setConnection } from '../api';
import { act, app, categoryName, reload } from '../app';
import { h, toast } from '../dom';

export function settingsView(): HTMLElement {
  return h(
    'div',
    null,
    h('h1', null, 'Settings'),
    connectionForm(),
    isConnected() && app.data ? [alertsForm(), receiptSendersForm(), rulesList(), importForm()] : null,
  );
}

function connectionForm(): HTMLElement {
  const c = getConnection();
  const url = h('input', { value: c.url, placeholder: 'https://script.google.com/macros/s/…/exec', type: 'url' });
  const token = h('input', { value: c.token, placeholder: 'API token from setup()', type: 'password', autocomplete: 'off' });
  return h(
    'form',
    {
      class: 'card form',
      onsubmit: async (e: Event) => {
        e.preventDefault();
        setConnection(url.value, token.value);
        await reload();
        if (app.data) toast('Connected.');
      },
    },
    h('h2', null, 'Backend connection'),
    h('p', { class: 'muted' }, 'Stored only on this device.'),
    h('label', null, 'Web app URL', url),
    h('label', null, 'API token', token),
    h('button', { type: 'submit' }, 'Save and connect'),
  );
}

function alertsForm(): HTMLElement {
  const s = app.data!.settings;
  const threshold = h('input', { type: 'number', min: '10', max: '100', step: '5', value: Math.round(s.alertThreshold * 100) });
  const email = h('input', { type: 'checkbox', checked: s.emailAlerts });
  return h(
    'form',
    {
      class: 'card form',
      onsubmit: (e: Event) => {
        e.preventDefault();
        const pct = Math.min(100, Math.max(10, Number(threshold.value) || 75));
        void act(() => call('saveSettings', { settings: { alertThreshold: pct / 100, emailAlerts: email.checked } }), 'Saved.');
      },
    },
    h('h2', null, 'Alerts'),
    h('label', null, 'Warn me when a category reaches (%)', threshold),
    h('label', { class: 'check' }, email, 'Email me at that point and when I go over'),
    h('button', { type: 'submit', class: 'secondary' }, 'Save'),
  );
}

function receiptSendersForm(): HTMLElement {
  const senders = h('textarea', { rows: 3, placeholder: 'orders@store.com, receipts@another.ca', value: app.data!.settings.receiptSenders });
  senders.value = app.data!.settings.receiptSenders;
  return h(
    'form',
    {
      class: 'card form',
      onsubmit: (e: Event) => {
        e.preventDefault();
        void act(() => call('saveSettings', { settings: { receiptSenders: senders.value.trim() } }), 'Saved.');
      },
    },
    h('h2', null, 'Store receipt emails'),
    h(
      'p',
      { class: 'muted' },
      'Esso, Skip and Roots receipts are read automatically. Add other stores’ sender addresses here and Gemini will read their receipts (needs the Gemini key).',
    ),
    senders,
    h('button', { type: 'submit', class: 'secondary' }, 'Save'),
  );
}

function rulesList(): HTMLElement {
  const rules = [...app.data!.rules].sort((a, b) => a.pattern.localeCompare(b.pattern));
  return h(
    'div',
    { class: 'card' },
    h('h2', null, 'Learned rules'),
    h('p', { class: 'muted' }, 'Created when you change a transaction’s category. A merchant containing the text goes to the category.'),
    rules.length === 0
      ? h('p', { class: 'empty' }, 'None yet.')
      : h(
          'div',
          { class: 'list' },
          rules.map((r) =>
            h(
              'div',
              { class: 'row' },
              h('div', { class: 'grow' }, h('div', null, r.pattern), h('small', null, `→ ${categoryName(r.categoryId)}${r.hits ? ` · used ${r.hits}×` : ''}`)),
              h(
                'button',
                { class: 'icon', 'aria-label': `Delete rule ${r.pattern}`, onclick: () => void act(() => call('deleteRule', { pattern: r.pattern }), 'Rule deleted.') },
                '×',
              ),
            ),
          ),
        ),
  );
}

function importForm(): HTMLElement {
  const text = h('textarea', { rows: 5, placeholder: '{ "categories": [...], "rules": [...] }' });
  return h(
    'form',
    {
      class: 'card form',
      onsubmit: (e: Event) => {
        e.preventDefault();
        let setup: SetupImport;
        try {
          setup = JSON.parse(text.value) as SetupImport;
        } catch {
          return toast('That is not valid JSON.', 'error');
        }
        void act(async () => {
          const r = await call('importSetup', { setup });
          text.value = '';
          toast(`Imported ${r.categories} categories, ${r.rules} rules and ${r.transactions} transactions.`);
        });
      },
    },
    h('h2', null, 'Import setup'),
    h('p', { class: 'muted' }, 'Paste a setup (budgets and rules) to apply it in one go.'),
    text,
    h('button', { type: 'submit', class: 'secondary' }, 'Import'),
  );
}
