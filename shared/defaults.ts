import type { Category, Settings } from './types';

/** Starting categories. Budgets are 0 here on purpose: real amounts are imported, not committed. */
export const DEFAULT_CATEGORIES: ReadonlyArray<Omit<Category, 'sortOrder'>> = [
  { id: 'groceries', name: 'Groceries', budget: 0, kind: 'monthly', fixed: false, archived: false },
  { id: 'eating-out', name: 'Eating out', budget: 0, kind: 'monthly', fixed: false, archived: false },
  { id: 'household', name: 'Household', budget: 0, kind: 'monthly', fixed: false, archived: false },
  { id: 'utilities', name: 'Utilities', budget: 0, kind: 'monthly', fixed: true, archived: false },
  { id: 'gasoline', name: 'Gasoline', budget: 0, kind: 'monthly', fixed: false, archived: false },
  { id: 'insurance', name: 'Insurance', budget: 0, kind: 'monthly', fixed: true, archived: false },
  { id: 'car-payment', name: 'Car payment', budget: 0, kind: 'monthly', fixed: true, archived: false },
  { id: 'rent', name: 'Rent', budget: 0, kind: 'monthly', fixed: true, archived: false },
  { id: 'wifi', name: 'WiFi', budget: 0, kind: 'monthly', fixed: true, archived: false },
  { id: 'cellphone', name: 'Cellphone', budget: 0, kind: 'monthly', fixed: true, archived: false },
  { id: 'subscriptions', name: 'Subscriptions', budget: 0, kind: 'monthly', fixed: true, archived: false },
  { id: 'shopping', name: 'Shopping', budget: 0, kind: 'monthly', fixed: false, archived: false },
  { id: 'other', name: 'Other', budget: 0, kind: 'monthly', fixed: false, archived: false },
];

export const FALLBACK_CATEGORY_ID = 'other';

export const DEFAULT_SETTINGS: Settings = {
  alertThreshold: 0.75,
  emailAlerts: true,
  monthlyIncome: 0,
  receiptSenders: '',
};

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'category'
  );
}
