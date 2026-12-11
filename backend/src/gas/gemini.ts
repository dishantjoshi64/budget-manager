// Google Gemini (free tier) for reading receipts and guessing categories of new merchants.
// Needs the GEMINI_API_KEY script property; everything else works without it.

import type { Category } from '../../../shared/types';
import { getProp } from './config';
import type { RawReceiptItem } from '../logic/receipt';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';

export function geminiAvailable(): boolean {
  return !!getProp('GEMINI_API_KEY');
}

function callGemini(parts: object[], schema: object): unknown {
  const key = getProp('GEMINI_API_KEY');
  if (!key) throw new Error('Gemini API key not set (script property GEMINI_API_KEY).');
  const model = getProp('GEMINI_MODEL') || 'gemini-flash-latest';
  const res = UrlFetchApp.fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': key },
    muteHttpExceptions: true,
    payload: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0 },
    }),
  });
  const code = res.getResponseCode();
  if (code !== 200) throw new Error(`Gemini error ${code}: ${res.getContentText().slice(0, 300)}`);
  const body = JSON.parse(res.getContentText());
  const text: string | undefined = body?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini returned no answer.');
  return JSON.parse(text);
}

function categoryList(categories: readonly Category[]): string {
  return categories
    .filter((c) => c.kind === 'monthly' && !c.archived)
    .map((c) => `- ${c.id}: ${c.name}`)
    .join('\n');
}

/** Best category id for a merchant name, or null. */
export function guessCategory(merchant: string, categories: readonly Category[]): string | null {
  if (!geminiAvailable() || !merchant.trim()) return null;
  const out = callGemini(
    [
      {
        text:
          `A purchase in Canada was made at the merchant "${merchant}". ` +
          `Pick the budget category that fits best. If unsure, use "other".\n` +
          `Categories (id: name):\n${categoryList(categories)}`,
      },
    ],
    { type: 'OBJECT', properties: { categoryId: { type: 'STRING' } }, required: ['categoryId'] },
  ) as { categoryId?: string };
  return out.categoryId ?? null;
}

export interface ReceiptAiResult {
  merchant: string;
  date: string;
  total: number;
  items: RawReceiptItem[];
}

export function readReceipt(imageBase64: string, mimeType: string, categories: readonly Category[]): ReceiptAiResult {
  const out = callGemini(
    [
      { inline_data: { mime_type: mimeType, data: imageBase64 } },
      {
        text:
          'Read this store receipt. Return the store name, the purchase date as YYYY-MM-DD ' +
          '(empty if not shown), the total actually paid including tax, and every purchased item ' +
          'with its final price after item discounts (do not list tax, subtotal or payment lines as items). ' +
          'Put each item in one of these budget categories (id: name):\n' +
          categoryList(categories),
      },
    ],
    {
      type: 'OBJECT',
      properties: {
        merchant: { type: 'STRING' },
        date: { type: 'STRING' },
        total: { type: 'NUMBER' },
        items: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              description: { type: 'STRING' },
              amount: { type: 'NUMBER' },
              categoryId: { type: 'STRING' },
            },
            required: ['description', 'amount', 'categoryId'],
          },
        },
      },
      required: ['merchant', 'total', 'items'],
    },
  ) as Partial<ReceiptAiResult>;
  return {
    merchant: out.merchant ?? '',
    date: out.date ?? '',
    total: Number(out.total) || 0,
    items: Array.isArray(out.items) ? out.items : [],
  };
}
