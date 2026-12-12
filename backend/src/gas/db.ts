// The Google Sheet is the database: one tab per table, a header row, one row per record.
// All reads and writes go through this file, so the storage could be swapped later.

import type { Category, Recurring, Rule, Settings, Transaction } from '../../../shared/types';
import { DEFAULT_SETTINGS } from '../../../shared/defaults';
import { requireProp } from './config';

type ColType = 'string' | 'number' | 'bool';
type Columns<T> = ReadonlyArray<readonly [keyof T & string, ColType]>;

class Table<T extends object> {
  private cache: T[] | null = null;

  constructor(
    readonly name: string,
    readonly columns: Columns<T>,
    private readonly key: keyof T & string,
  ) {}

  sheet(): GoogleAppsScript.Spreadsheet.Sheet {
    const ss = SpreadsheetApp.openById(requireProp('SPREADSHEET_ID'));
    const sh = ss.getSheetByName(this.name);
    if (!sh) throw new Error(`Sheet "${this.name}" missing. Run setup() again.`);
    return sh;
  }

  /** Creates the tab and header row if missing. Text columns are formatted as text so
   *  Sheets never turns "2026-12-01" into a date. */
  ensure(ss: GoogleAppsScript.Spreadsheet.Spreadsheet): void {
    let sh = ss.getSheetByName(this.name);
    if (!sh) sh = ss.insertSheet(this.name);
    const headers = this.columns.map(([c]) => c);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
    this.columns.forEach(([, type], i) => {
      if (type === 'string') sh!.getRange(2, i + 1, sh!.getMaxRows() - 1, 1).setNumberFormat('@');
    });
  }

  all(): T[] {
    if (this.cache) return this.cache;
    const sh = this.sheet();
    const last = sh.getLastRow();
    if (last < 2) return (this.cache = []);
    const values = sh.getRange(2, 1, last - 1, this.columns.length).getValues();
    this.cache = values.filter((row) => row[0] !== '' && row[0] !== null).map((row) => this.fromRow(row));
    return this.cache;
  }

  find(keyValue: string): T | undefined {
    return this.all().find((r) => String(r[this.key]) === keyValue);
  }

  append(rows: T[]): void {
    if (rows.length === 0) return;
    const sh = this.sheet();
    const start = sh.getLastRow() + 1;
    sh.getRange(start, 1, rows.length, this.columns.length).setValues(rows.map((r) => this.toRow(r)));
    this.cache?.push(...rows);
  }

  update(keyValue: string, patch: Partial<T>): T {
    const rows = this.all();
    const idx = rows.findIndex((r) => String(r[this.key]) === keyValue);
    if (idx < 0) throw new Error(`${this.name}: ${keyValue} not found`);
    const updated = { ...rows[idx]!, ...patch } as T;
    this.sheet().getRange(idx + 2, 1, 1, this.columns.length).setValues([this.toRow(updated)]);
    rows[idx] = updated;
    return updated;
  }

  upsert(row: T): T {
    const k = String(row[this.key]);
    if (this.find(k)) return this.update(k, row);
    this.append([row]);
    return row;
  }

  remove(keyValue: string): void {
    const rows = this.all();
    const idx = rows.findIndex((r) => String(r[this.key]) === keyValue);
    if (idx < 0) return;
    this.sheet().deleteRow(idx + 2);
    rows.splice(idx, 1);
  }

  private fromRow(row: unknown[]): T {
    const o: Record<string, unknown> = {};
    this.columns.forEach(([name, type], i) => {
      const v = row[i];
      if (v === '' || v === null || v === undefined) {
        if (type === 'bool') o[name] = false;
        else if (type === 'number') o[name] = 0;
        return; // optional string fields stay undefined
      }
      if (type === 'number') o[name] = Number(v);
      else if (type === 'bool') o[name] = v === true || v === 'TRUE' || v === 'true';
      else if (v instanceof Date) o[name] = Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      else o[name] = String(v);
    });
    return o as T;
  }

  private toRow(r: T): unknown[] {
    return this.columns.map(([name, type]) => {
      const v = (r as Record<string, unknown>)[name];
      if (v === undefined || v === null) return type === 'bool' ? false : '';
      return v;
    });
  }
}

export const transactions = new Table<Transaction>(
  'Transactions',
  [
    ['id', 'string'],
    ['date', 'string'],
    ['amount', 'number'],
    ['merchant', 'string'],
    ['categoryId', 'string'],
    ['source', 'string'],
    ['status', 'string'],
    ['card', 'string'],
    ['note', 'string'],
    ['externalId', 'string'],
    ['splitGroup', 'string'],
    ['createdBy', 'string'],
    ['createdAt', 'string'],
  ],
  'id',
);

export const categories = new Table<Category>(
  'Categories',
  [
    ['id', 'string'],
    ['name', 'string'],
    ['budget', 'number'],
    ['kind', 'string'],
    ['fixed', 'bool'],
    ['tripStart', 'string'],
    ['tripEnd', 'string'],
    ['tripActive', 'bool'],
    ['archived', 'bool'],
    ['sortOrder', 'number'],
  ],
  'id',
);

export const rules = new Table<Rule>(
  'Rules',
  [
    ['pattern', 'string'],
    ['categoryId', 'string'],
    ['createdAt', 'string'],
    ['hits', 'number'],
  ],
  'pattern',
);

export const recurring = new Table<Recurring>(
  'Recurring',
  [
    ['id', 'string'],
    ['merchant', 'string'],
    ['amount', 'number'],
    ['categoryId', 'string'],
    ['day', 'number'],
    ['active', 'bool'],
  ],
  'id',
);

interface KV {
  key: string;
  value: string;
}
const settingsTable = new Table<KV>('Settings', [['key', 'string'], ['value', 'string']], 'key');

/** Keys of alerts already sent ("2026-12:groceries:0.75") and of processed emails. */
interface Seen {
  key: string;
  at: string;
  note: string;
}
export const sentAlerts = new Table<Seen>('Alerts', [['key', 'string'], ['at', 'string'], ['note', 'string']], 'key');
export const processedEmails = new Table<Seen>(
  'Emails',
  [['key', 'string'], ['at', 'string'], ['note', 'string']],
  'key',
);

export const ALL_TABLES = [transactions, categories, rules, recurring, settingsTable, sentAlerts, processedEmails];

export function getSettings(): Settings {
  const kv = Object.fromEntries(settingsTable.all().map((r) => [r.key, r.value]));
  return {
    alertThreshold: kv.alertThreshold ? Number(kv.alertThreshold) : DEFAULT_SETTINGS.alertThreshold,
    emailAlerts: kv.emailAlerts ? kv.emailAlerts === 'true' : DEFAULT_SETTINGS.emailAlerts,
    monthlyIncome: kv.monthlyIncome ? Number(kv.monthlyIncome) : DEFAULT_SETTINGS.monthlyIncome,
    receiptSenders: kv.receiptSenders ?? DEFAULT_SETTINGS.receiptSenders,
  };
}

export function saveSettings(patch: Partial<Settings>): Settings {
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    settingsTable.upsert({ key, value: String(value) });
  }
  return getSettings();
}
