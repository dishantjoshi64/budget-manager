// Script Properties: settings that live in your Google account, never in the repo.
//   SPREADSHEET_ID  the Google Sheet holding your data (created by setup())
//   API_TOKEN       the secret the web app and the Shortcut send with every request
//   SETUP_AT        unix seconds; emails older than this are ignored ("start fresh")
//   GEMINI_API_KEY  optional, from aistudio.google.com; enables receipts and category guesses
//   GEMINI_MODEL    optional, defaults to gemini-flash-latest

export type PropName = 'SPREADSHEET_ID' | 'API_TOKEN' | 'SETUP_AT' | 'GEMINI_API_KEY' | 'GEMINI_MODEL';

export function getProp(name: PropName): string | null {
  return PropertiesService.getScriptProperties().getProperty(name);
}

export function setProp(name: PropName, value: string): void {
  PropertiesService.getScriptProperties().setProperty(name, value);
}

export function requireProp(name: PropName): string {
  const v = getProp(name);
  if (!v) throw new Error(`Script property ${name} is not set. Run setup() first.`);
  return v;
}

export function timeZone(): string {
  return Session.getScriptTimeZone() || 'America/Toronto';
}

export function today(): string {
  return Utilities.formatDate(new Date(), timeZone(), 'yyyy-MM-dd');
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function formatDate(d: Date): string {
  return Utilities.formatDate(d, timeZone(), 'yyyy-MM-dd');
}

export function newId(): string {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 16);
}

export function ownerEmail(): string {
  return Session.getEffectiveUser().getEmail();
}
