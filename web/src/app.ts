// App state shared by the views: the month on screen and the data loaded for it.

import type { Category, MonthState } from '../../shared/types';
import { call, isConnected } from './api';
import { todayLocal, toast } from './dom';

export type View = 'dashboard' | 'transactions' | 'add' | 'budgets' | 'settings';

export const app = {
  view: 'dashboard' as View,
  month: todayLocal().slice(0, 7),
  data: null as MonthState | null,
  loading: false,
  /** Category filter for the transactions view. */
  filter: '' as string,
  render: () => {},
};

export async function reload(): Promise<void> {
  if (!isConnected()) {
    app.data = null;
    app.render();
    return;
  }
  app.loading = true;
  app.render();
  try {
    app.data = await call('getMonth', { month: app.month });
  } catch (e) {
    toast((e as Error).message, 'error');
  } finally {
    app.loading = false;
    app.render();
  }
}

export function go(view: View, filter = ''): void {
  app.view = view;
  app.filter = filter;
  app.render();
  window.scrollTo(0, 0);
}

export function categoriesFor(kind?: Category['kind'], includeArchived = false): Category[] {
  return (app.data?.categories ?? []).filter(
    (c) => (includeArchived || !c.archived) && (!kind || c.kind === kind),
  );
}

export function categoryName(id: string): string {
  return app.data?.categories.find((c) => c.id === id)?.name ?? id;
}

/** Runs an action, shows errors, then reloads the month. */
export async function act(fn: () => Promise<unknown>, success?: string): Promise<boolean> {
  try {
    await fn();
    if (success) toast(success);
    await reload();
    return true;
  } catch (e) {
    toast((e as Error).message, 'error');
    return false;
  }
}
