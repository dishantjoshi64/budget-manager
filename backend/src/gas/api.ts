// The web app endpoint. Every request is a POST with a JSON body:
//   { "token": "...", "action": "getMonth", "payload": { ... } }
// The web app sends it as text/plain so browsers don't need a CORS preflight
// (Apps Script can't answer one).

import type { ApiAction, ApiRequestMap, ApiResponseMap } from '../../../shared/types';
import { getProp } from './config';
import * as db from './db';
import * as svc from './service';

type Handlers = { [A in ApiAction]: (p: ApiRequestMap[A]) => ApiResponseMap[A] };

const WRITE_ACTIONS = new Set<ApiAction>([
  'addTransaction',
  'addTransactions',
  'updateTransaction',
  'deleteTransaction',
  'saveCategory',
  'deleteCategory',
  'saveSettings',
  'deleteRule',
  'importSetup',
  'shortcut',
  'saveRecurring',
  'deleteRecurring',
]);

const handlers: Handlers = {
  getMonth: (p) => svc.getMonth(p.month),
  addTransaction: (p) => {
    const r = svc.record({ ...p.txn, status: p.txn.status ?? 'posted' });
    return { txn: r.txn, duplicateOf: r.duplicateOf, message: r.message };
  },
  addTransactions: (p) => ({
    txns: p.txns.map((t) => svc.record({ ...t, status: 'posted' }).txn),
  }),
  updateTransaction: (p) => ({ txn: svc.updateTransaction(p) }),
  deleteTransaction: (p) => {
    svc.deleteTransaction(p.id);
    return { ok: true };
  },
  saveCategory: (p) => ({ category: svc.saveCategory(p.category) }),
  deleteCategory: (p) => {
    svc.archiveCategory(p.id);
    return { ok: true };
  },
  saveSettings: (p) => ({ settings: db.saveSettings(p.settings) }),
  deleteRule: (p) => {
    db.rules.remove(p.pattern);
    return { ok: true };
  },
  importSetup: (p) => svc.importSetup(p.setup),
  saveRecurring: (p) => ({ recurring: svc.saveRecurring(p.recurring) }),
  deleteRecurring: (p) => {
    svc.deleteRecurring(p.id);
    return { ok: true };
  },
  shortcut: (p) => svc.fromShortcut(p),
  parseReceipt: (p) => svc.parseReceiptImage(p.imageBase64, p.mimeType),
};

export function handlePost(e: GoogleAppsScript.Events.DoPost): GoogleAppsScript.Content.TextOutput {
  let result: unknown;
  try {
    const req = JSON.parse(e.postData?.contents || '{}') as { token?: string; action?: ApiAction; payload?: unknown };
    const expected = getProp('API_TOKEN');
    if (!expected || !req.token || !safeEqual(req.token, expected)) throw new Error('Not authorized');
    const action = req.action;
    if (!action || !(action in handlers)) throw new Error(`Unknown action: ${String(action)}`);
    const run = () => (handlers[action] as (p: unknown) => unknown)(req.payload ?? {});
    result = { ok: true, data: WRITE_ACTIONS.has(action) ? withLock(run) : run() };
  } catch (err) {
    result = { ok: false, error: (err as Error).message || String(err) };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

export function withLock<T>(fn: () => T): T {
  const lock = LockService.getScriptLock();
  lock.waitLock(25_000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
