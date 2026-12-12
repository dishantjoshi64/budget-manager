// Types shared by the Apps Script backend and the web app.
// Dates are "YYYY-MM-DD" strings in the script's time zone; months are "YYYY-MM".
// Amounts are dollars (CAD). Positive = money spent, negative = refund.

export type CategoryKind = 'monthly' | 'trip';

export interface Category {
  id: string;
  name: string;
  /** Monthly budget for 'monthly' categories, total budget for trips. 0 = tracked, no limit. */
  budget: number;
  kind: CategoryKind;
  /**
   * Fixed bills (rent, insurance, phone...) keep their category even while a trip is active.
   */
  fixed: boolean;
  /** Trips only: first and last day (inclusive). Missing end = open-ended. */
  tripStart?: string;
  tripEnd?: string;
  /** Trips only: switched on/off by hand, ignoring dates. */
  tripActive?: boolean;
  archived: boolean;
  sortOrder: number;
}

export type TxnSource = 'chexy' | 'bill-email' | 'receipt-email' | 'shortcut' | 'manual' | 'receipt' | 'recurring';
export type TxnStatus = 'posted' | 'upcoming';

export interface Transaction {
  id: string;
  date: string;
  amount: number;
  merchant: string;
  categoryId: string;
  source: TxnSource;
  status: TxnStatus;
  /** e.g. "TD 1234" */
  card?: string;
  note?: string;
  /** Stable id from the source, used to avoid recording one payment twice. */
  externalId?: string;
  /** Lines split from one receipt share a group id. */
  splitGroup?: string;
  /** Who recorded it (for a shared budget later). */
  createdBy?: string;
  createdAt: string;
}

export interface Rule {
  /** Normalized merchant text; a merchant matches if it contains this. */
  pattern: string;
  categoryId: string;
  createdAt: string;
  hits: number;
}

export interface Settings {
  /** Fraction of a budget that triggers the early warning (0.75 = 75%). */
  alertThreshold: number;
  /** Send alert emails. */
  emailAlerts: boolean;
  /** Monthly income, optional; only used for the summary. */
  monthlyIncome: number;
  /** Extra senders whose receipt emails are read by Gemini, comma-separated (e.g. orders@store.com). */
  receiptSenders: string;
}

export interface CategorySummary {
  categoryId: string;
  spent: number;
  upcoming: number;
  budget: number;
  /** spent / budget, 0 when there is no budget. */
  ratio: number;
}

/** A charge that hits a card every month without an email (e.g. a phone bill on autopay). */
export interface Recurring {
  id: string;
  merchant: string;
  amount: number;
  categoryId: string;
  /** Day of the month it is charged (29-31 fall back to the month's last day). */
  day: number;
  active: boolean;
}

export interface MonthState {
  month: string;
  categories: Category[];
  transactions: Transaction[];
  summaries: CategorySummary[];
  /** Totals over monthly categories only; trips are reported separately. */
  totalSpent: number;
  totalBudget: number;
  settings: Settings;
  rules: Rule[];
  recurring: Recurring[];
}

/** One line of a receipt, as proposed by the AI and confirmed by the user. */
export interface ReceiptLine {
  description: string;
  amount: number;
  categoryId: string;
}

export interface ReceiptParse {
  merchant: string;
  date: string;
  total: number;
  lines: ReceiptLine[];
  /** Sum of lines after tax was shared out; may differ from total by rounding. */
  linesTotal: number;
}

// ---- API ----------------------------------------------------------------

export interface ApiRequestMap {
  getMonth: { month: string };
  addTransaction: {
    txn: Omit<Transaction, 'id' | 'createdAt' | 'categoryId' | 'status'> & {
      categoryId?: string;
      status?: TxnStatus;
    };
  };
  addTransactions: { txns: Array<Omit<Transaction, 'id' | 'createdAt' | 'status'>> };
  updateTransaction: { id: string; patch: Partial<Omit<Transaction, 'id' | 'createdAt'>>; learnRule?: boolean };
  deleteTransaction: { id: string };
  saveCategory: { category: Partial<Category> & { name: string } };
  deleteCategory: { id: string };
  saveSettings: { settings: Partial<Settings> };
  deleteRule: { pattern: string };
  saveRecurring: { recurring: Partial<Recurring> & Pick<Recurring, 'merchant' | 'amount' | 'categoryId' | 'day'> };
  deleteRecurring: { id: string };
  importSetup: { setup: SetupImport };
  shortcut: { merchant: string; amount: string | number; card?: string; date?: string };
  parseReceipt: { imageBase64: string; mimeType: string };
}

export interface ApiResponseMap {
  getMonth: MonthState;
  addTransaction: { txn: Transaction; duplicateOf?: string; message: string };
  addTransactions: { txns: Transaction[] };
  updateTransaction: { txn: Transaction };
  deleteTransaction: { ok: true };
  saveCategory: { category: Category };
  deleteCategory: { ok: true };
  saveSettings: { settings: Settings };
  deleteRule: { ok: true };
  saveRecurring: { recurring: Recurring };
  deleteRecurring: { ok: true };
  importSetup: { categories: number; rules: number; transactions: number };
  shortcut: { message: string; txnId: string; duplicate: boolean };
  parseReceipt: ReceiptParse;
}

export type ApiAction = keyof ApiRequestMap;

export type ApiResult<A extends ApiAction> =
  | { ok: true; data: ApiResponseMap[A] }
  | { ok: false; error: string };

/** Personal starting setup, pasted into the app once (kept out of the public repo). */
export interface SetupImport {
  categories?: Array<Partial<Category> & { name: string }>;
  rules?: Array<{ pattern: string; categoryId: string }>;
  settings?: Partial<Settings>;
  recurring?: Array<Pick<Recurring, 'merchant' | 'amount' | 'categoryId' | 'day'> & { id?: string }>;
  /** Past spending to load once (e.g. the month before the app started). Importing twice adds nothing. */
  transactions?: Array<{ date: string; amount: number; merchant: string; categoryId: string; note?: string; card?: string }>;
}
