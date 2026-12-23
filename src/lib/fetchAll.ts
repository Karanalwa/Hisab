import type { InvoiceItem } from "./types";

/**
 * Range-loop helper: Supabase/PostgREST silently caps a plain select at
 * 1000 rows, which made dashboard/dues/reports under-report at scale.
 * `makeQuery(from, to)` must return a fresh query builder each call with
 * `.range(from, to)` applied (builders are single-use once awaited).
 *
 * Returns every row, or the rows fetched so far plus the error so callers
 * can surface a banner instead of rendering a fake "empty" state.
 */
export type PageResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

export async function fetchAll<T>(
  makeQuery: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize = 1000
): Promise<{ rows: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await makeQuery(from, from + pageSize - 1);
    if (error) return { rows, error };
    const page = data || [];
    rows.push(...page);
    if (page.length < pageSize) return { rows, error: null };
  }
}

/** True when the error looks like "table/relation does not exist" (migration not run yet). */
export function isMissingTableError(error: { message: string } | null | undefined): boolean {
  if (!error) return false;
  const m = error.message.toLowerCase();
  return (
    m.includes("does not exist") ||
    m.includes("could not find the table") ||
    m.includes("schema cache")
  );
}

export type CreditNoteRow = {
  id: string;
  invoice_id: string;
  total: number;
  date: string;
  no?: string;
  reason?: string;
  items?: InvoiceItem[];
};

/**
 * Fetch credit notes (optionally within a date range). If the table does
 * not exist yet (migration pending) this returns [] with `missing: true`
 * instead of crashing the page — dues then fall back to pre-credit-note
 * behaviour, which is the best available until the migration runs.
 */
export async function fetchCreditNotes(
  supabase: {
    from: (table: string) => {
      select: (cols: string) => {
        gte: (col: string, v: string) => unknown;
        lte: (col: string, v: string) => unknown;
        order: (col: string, opts: { ascending: boolean }) => {
          range: (from: number, to: number) => PromiseLike<PageResult<CreditNoteRow>>;
        };
        range: (from: number, to: number) => PromiseLike<PageResult<CreditNoteRow>>;
      };
    };
  },
  range?: { from?: string; to?: string }
): Promise<{ rows: CreditNoteRow[]; missing: boolean; error: { message: string } | null }> {
  const { rows, error } = await fetchAll<CreditNoteRow>((from, to) => {
    let q = supabase
      .from("credit_notes")
      .select("id,invoice_id,total,date,no,reason,items") as unknown as {
      gte: (c: string, v: string) => typeof q;
      lte: (c: string, v: string) => typeof q;
      order: (c: string, o: { ascending: boolean }) => {
        range: (f: number, t: number) => PromiseLike<PageResult<CreditNoteRow>>;
      };
    };
    if (range?.from) q = q.gte("date", range.from);
    if (range?.to) q = q.lte("date", range.to);
    return q.order("date", { ascending: false }).range(from, to);
  });
  if (error && isMissingTableError(error)) return { rows: [], missing: true, error: null };
  return { rows, missing: false, error };
}

/** Sum of credit-note totals keyed by invoice id. */
export function creditTotalsByInvoice(notes: CreditNoteRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const cn of notes) {
    map.set(cn.invoice_id, (map.get(cn.invoice_id) || 0) + (cn.total || 0));
  }
  return map;
}
