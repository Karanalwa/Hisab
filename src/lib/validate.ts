import { INDIAN_STATES, STATE_GST_CODES, stateFromGstin } from "./states";
import type { InvoiceItem } from "./types";

/**
 * Shared validation for client forms and server actions.
 * The `*Input` helpers return a user-facing error string, or null if valid.
 * Server actions must run these even though the UI also checks — form data
 * can be posted directly, bypassing the browser.
 */

export const GST_SLABS = [0, 5, 12, 18, 28];

export const PAY_MODES = ["Cash", "UPI", "Card", "Credit"];
/** Modes a due-collection payment can be recorded in (no "Credit"). */
export const PAYMENT_MODES = ["Cash", "UPI", "Card", "Cheque", "Bank"];

export const EXPENSE_CATEGORIES = [
  "Rent", "Salary", "Utilities", "Transport", "Supplies", "Marketing", "Other",
];

export type ActionResult = { error?: string; ok?: true };

/** Turn a Supabase/Postgres error into a friendly message. Missing-table /
 *  missing-function errors (migration not run yet) get a clear hint instead
 *  of a raw Postgres message. */
export function friendlyDbError(
  error: { message?: string; code?: string } | null | undefined,
  fallback = "Something went wrong. Please try again."
): string {
  if (!error) return fallback;
  const msg = error.message || "";
  if (
    error.code === "42P01" || // undefined_table
    error.code === "PGRST205" || // table not in schema cache
    /relation .* does not exist/i.test(msg) ||
    /could not find the table/i.test(msg)
  ) {
    return "This feature's database table is missing. Please run the latest database migration (supabase/run_all_migrations.sql) and try again.";
  }
  if (isMissingFunctionError(error)) {
    return "This feature is not available yet. Please run the latest database migration (supabase/run_all_migrations.sql) and try again.";
  }
  if (error.code === "23505") return "A record with these details already exists.";
  if (error.code === "23503") return "This record is linked to other data and cannot be changed.";
  if (error.code === "23514") return "One of the values is not allowed. Please check the form and try again.";
  // Never reflect raw provider text for auth-style errors; DB messages here
  // are our own RPC raise messages, which are written for users.
  return msg || fallback;
}

/** True when an RPC doesn't exist yet (migration not run). */
export function isMissingFunctionError(
  error: { message?: string; code?: string } | null | undefined
): boolean {
  if (!error) return false;
  const msg = error.message || "";
  return (
    error.code === "PGRST202" ||
    error.code === "42883" || // undefined_function
    /could not find the function/i.test(msg) ||
    /function .* does not exist/i.test(msg)
  );
}

export function isMissingTableError(
  error: { message?: string; code?: string } | null | undefined
): boolean {
  if (!error) return false;
  const msg = error.message || "";
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /relation .* does not exist/i.test(msg) ||
    /could not find the table/i.test(msg)
  );
}

// ---------------------------------------------------------------- GSTIN

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** GSTIN checksum (Luhn mod-36 over the first 14 characters). */
function gstinChecksumOk(g: string): boolean {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const factor = i % 2 === 0 ? 1 : 2;
    const product = GSTIN_CHARS.indexOf(g[i]) * factor;
    sum += Math.floor(product / 36) + (product % 36);
  }
  const check = GSTIN_CHARS[(36 - (sum % 36)) % 36];
  return check === g[14];
}

/** Build a format-valid GSTIN from a 2-digit state code + 10-char PAN-like
 *  block (used for demo/seed data so it passes checksum validation). */
export function makeGstin(stateCode: string, pan: string): string {
  const base = `${stateCode}${pan.toUpperCase()}1Z`;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const factor = i % 2 === 0 ? 1 : 2;
    const product = GSTIN_CHARS.indexOf(base[i]) * factor;
    sum += Math.floor(product / 36) + (product % 36);
  }
  return base + GSTIN_CHARS[(36 - (sum % 36)) % 36];
}

export function normalizeGstin(v: string): string {
  return (v || "").trim().toUpperCase().replace(/[\s-]/g, "");
}

/** Format + state code (01-38) + checksum. */
export function isValidGSTIN(v: string): boolean {
  const g = normalizeGstin(v);
  if (!GSTIN_RE.test(g)) return false;
  const code = parseInt(g.slice(0, 2), 10);
  if (code < 1 || code > 38) return false;
  return gstinChecksumOk(g);
}

/** Two-digit state code of a GSTIN, or "" if it doesn't look like one. */
export function gstinStateCode(v: string): string {
  const g = normalizeGstin(v);
  return /^\d{2}/.test(g) ? g.slice(0, 2) : "";
}

export { stateFromGstin };

// ---------------------------------------------------------------- contact

/** Strip +91 / 91 / 0 prefixes and separators; returns 10 digits or "". */
export function normalizePhone(v: string): string {
  let d = (v || "").replace(/[^\d]/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
}

/** Indian mobile: 10 digits starting 6-9 (after normalising +91/spaces). */
export function isValidPhone(v: string): boolean {
  return /^[6-9]\d{9}$/.test(normalizePhone(v));
}

export function isValidPin(v: string): boolean {
  return /^[1-9]\d{5}$/.test((v || "").trim());
}

export function isValidUPI(v: string): boolean {
  return /^[a-zA-Z0-9._-]{2,}@[a-zA-Z][a-zA-Z0-9]{1,}$/.test((v || "").trim());
}

export function isValidEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((v || "").trim());
}

/** Real calendar date in YYYY-MM-DD form. */
export function isValidISODate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((v || "").trim());
  if (!m) return false;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

// ---------------------------------------------------------------- inputs

export type ProductInput = {
  name: string; hsn?: string; unit?: string;
  price: number; gst: number; stock: number; low: number; cost: number;
};

export function productInput(p: ProductInput): string | null {
  if (!p.name?.trim()) return "Product name is required.";
  if (p.name.trim().length > 200) return "Product name is too long.";
  if (p.hsn && !/^\d{4,8}$/.test(p.hsn.trim()))
    return "HSN code should be 4 to 8 digits.";
  if (!isNum(p.price) || p.price < 0) return "Price cannot be negative.";
  if (!GST_SLABS.includes(p.gst))
    return `GST rate must be one of ${GST_SLABS.join(", ")}%.`;
  if (!isNum(p.stock) || p.stock < 0) return "Stock cannot be negative.";
  if (!isNum(p.low) || p.low < 0) return "Low-stock alert level cannot be negative.";
  if (!isNum(p.cost) || p.cost < 0) return "Cost price cannot be negative.";
  return null;
}

export type CustomerInput = {
  name: string; phone?: string; gstin?: string; state?: string; address?: string;
};

export function customerInput(c: CustomerInput): string | null {
  if (!c.name?.trim()) return "Customer name is required.";
  if (c.phone?.trim() && !isValidPhone(c.phone))
    return "Enter a valid 10-digit mobile number.";
  if (c.gstin?.trim()) {
    if (!isValidGSTIN(c.gstin))
      return "GSTIN is not valid. Check the 15 characters and try again.";
    const gstState = stateFromGstin(c.gstin);
    if (c.state?.trim() && gstState && gstState !== c.state.trim())
      return `GSTIN belongs to ${gstState}, but state is set to ${c.state.trim()}. Please correct one of them.`;
  }
  if (c.state?.trim() && !INDIAN_STATES.includes(c.state.trim()))
    return "Select a valid state.";
  return null;
}

export type SettingsInput = {
  name: string; address?: string; pin?: string; gstin?: string;
  state?: string; phone?: string; invoice_prefix?: string; upi_id?: string;
};

export function settingsInput(s: SettingsInput): string | null {
  if (!s.name?.trim()) return "Shop name is required.";
  if (s.state?.trim() && !INDIAN_STATES.includes(s.state.trim()))
    return "Select a valid state.";
  if (s.gstin?.trim()) {
    if (!isValidGSTIN(s.gstin))
      return "GSTIN is not valid. Check the 15 characters and try again.";
    const expected = s.state?.trim() ? STATE_GST_CODES[s.state.trim()] : undefined;
    if (expected && gstinStateCode(s.gstin) !== expected) {
      const gstState = stateFromGstin(s.gstin);
      return `GSTIN belongs to ${gstState ?? "another state"}, but shop state is ${s.state?.trim()}. Please correct one of them.`;
    }
  }
  if (s.pin?.trim() && !isValidPin(s.pin))
    return "PIN code should be 6 digits.";
  if (s.phone?.trim() && !isValidPhone(s.phone))
    return "Enter a valid 10-digit mobile number.";
  if (s.upi_id?.trim() && !isValidUPI(s.upi_id))
    return "UPI ID doesn't look right (example: yourshop@okhdfcbank).";
  if (s.invoice_prefix && s.invoice_prefix.length > 12)
    return "Invoice prefix is too long (max 12 characters).";
  return null;
}

export type ExpenseInput = {
  date: string; category: string; amount: number; description?: string;
};

export function expenseInput(e: ExpenseInput): string | null {
  if (!isValidISODate(e.date)) return "Enter a valid date.";
  if (!e.category?.trim()) return "Select a category.";
  if (!isNum(e.amount) || e.amount <= 0)
    return "Expense amount must be more than zero.";
  return null;
}

export type PurchaseInput = {
  date: string; qty: number; cost: number; supplier?: string; note?: string;
};

export function purchaseInput(p: PurchaseInput): string | null {
  if (!isValidISODate(p.date)) return "Enter a valid date.";
  if (!isNum(p.qty) || p.qty <= 0) return "Quantity must be more than zero.";
  if (!isNum(p.cost) || p.cost < 0) return "Cost per unit cannot be negative.";
  return null;
}

/** Validate a due-collection payment against the amount still due. */
export function paymentAmount(amount: number, due: number): string | null {
  if (!isNum(amount) || amount <= 0)
    return "Payment amount must be more than zero.";
  if (due <= 0.01) return "This invoice is already fully paid.";
  if (amount > due + 0.01)
    return `Payment is more than the amount due (₹${due.toFixed(2)}).`;
  return null;
}

/** Validate billing cart lines. GST slab check is skipped for no-tax bills. */
export function cartLines(lines: InvoiceItem[], noTax: boolean): string | null {
  if (!Array.isArray(lines) || !lines.length) return "Cart is empty.";
  for (const l of lines) {
    if (!l || typeof l.name !== "string" || !l.name.trim())
      return "One of the items is missing a name.";
    if (!isNum(l.qty) || l.qty <= 0)
      return `Quantity for "${l.name}" must be more than zero.`;
    if (!isNum(l.price) || l.price < 0)
      return `Price for "${l.name}" cannot be negative.`;
    const disc = l.disc ?? 0;
    if (!isNum(disc) || disc < 0 || disc > 100)
      return `Discount for "${l.name}" must be between 0 and 100%.`;
    if (!noTax && !GST_SLABS.includes(l.gst ?? 0))
      return `GST rate for "${l.name}" must be one of ${GST_SLABS.join(", ")}%.`;
  }
  return null;
}
