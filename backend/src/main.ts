// Entry points Apps Script calls by name. build.mjs exposes each export as a
// top-level function so they appear in the Apps Script editor's Run menu.

import { getProp, setProp } from './gas/config';
import * as db from './gas/db';
import { handlePost, withLock } from './gas/api';
import { postDueBills, syncEmail as runSync } from './gas/gmail';
import { addRecurringForMonth, seedDefaultCategories } from './gas/service';

/** Run once from the Apps Script editor. Safe to run again: it only adds what's missing. */
export function setup(): void {
  let id = getProp('SPREADSHEET_ID');
  if (!id) {
    const ss = SpreadsheetApp.create('Budget Manager Data');
    id = ss.getId();
    setProp('SPREADSHEET_ID', id);
  }
  const ss = SpreadsheetApp.openById(id);
  db.ALL_TABLES.forEach((t) => t.ensure(ss));
  const blank = ss.getSheetByName('Sheet1');
  if (blank && ss.getSheets().length > 1) ss.deleteSheet(blank);

  seedDefaultCategories();

  if (!getProp('SETUP_AT')) setProp('SETUP_AT', String(Math.floor(Date.now() / 1000)));
  if (!getProp('API_TOKEN')) setProp('API_TOKEN', Utilities.getUuid() + Utilities.getUuid().slice(0, 8));

  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncEmail').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('daily').timeBased().everyDays(1).atHour(6).create();

  console.log(`Data sheet: ${ss.getUrl()}`);
  console.log(`Your API token (paste it into the app's Settings): ${getProp('API_TOKEN')}`);
}

/** Every 15 minutes. */
export function syncEmail(): void {
  const r = withLock(runSync);
  console.log(JSON.stringify(r));
}

/** Every morning. */
export function daily(): void {
  const added = withLock(addRecurringForMonth);
  const n = withLock(postDueBills);
  console.log(`Added ${added} recurring charge(s); posted ${n} due charge(s).`);
}

/** Run from the editor if you ever need a new token (the old one stops working). */
export function rotateToken(): void {
  setProp('API_TOKEN', Utilities.getUuid() + Utilities.getUuid().slice(0, 8));
  console.log(`New API token: ${getProp('API_TOKEN')}`);
}

export function doPost(e: GoogleAppsScript.Events.DoPost): GoogleAppsScript.Content.TextOutput {
  return handlePost(e);
}

export function doGet(): GoogleAppsScript.Content.TextOutput {
  return ContentService.createTextOutput('Budget Manager backend is running.');
}
