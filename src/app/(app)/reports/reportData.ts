import { fetchAll, fetchCreditNotes, type CreditNoteRow } from "@/lib/fetchAll";
import type { InvoiceItem, Payment } from "@/lib/types";

export type ReportInvoice = {
  id: string;
  no: string;
  date: string;
  customer_name: string;
  customer_gstin: string;
  customer_state: string;
  inter_state: boolean;
  no_tax: boolean;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  round: number;
  total: number;
  paid: number;
  payments: Payment[];
  pay_mode: string;
};

export type ReportData = {
  invoices: ReportInvoice[];
  creditNotes: CreditNoteRow[];
  invoiceError: { message: string } | null;
  creditError: { message: string } | null;
  expensesError: { message: string } | null;
  // Gross (invoices in range)
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  // Credit notes in range (estimated tax split from their items)
  creditTotal: number;
  creditTaxable: number;
  creditCgst: number;
  creditSgst: number;
  creditIgst: number;
  // Net of credit notes
  netTaxable: number;
  netCgst: number;
  netSgst: number;
  netIgst: number;
  netTotal: number;
  // Collections: payments received in range, by payment date
  collected: number;
  byMode: Record<string, number>;
  expensesTotal: number;
};

/**
 * Estimate a credit note's taxable/tax split from its stored items.
 * Items carry price/gst/qty (and disc when recorded); whether the original
 * bill was inter-state / no-tax is taken from the parent invoice when known.
 * The parts are scaled so they sum to the credit note's stored total.
 */
function creditNoteSplit(
  cn: CreditNoteRow,
  parent: ReportInvoice | undefined
): { taxable: number; cgst: number; sgst: number; igst: number } {
  const items: InvoiceItem[] = cn.items || [];
  let taxable = 0;
  let tax = 0;
  for (const it of items) {
    const line = (it.qty || 0) * (it.price || 0) * (1 - (it.disc || 0) / 100);
    taxable += line;
    if (!parent?.no_tax) tax += (line * (it.gst || 0)) / 100;
  }
  const estimated = taxable + tax;
  const total = cn.total || 0;
  if (estimated <= 0) {
    // No item detail: treat the whole amount as taxable value reduction.
    return { taxable: total, cgst: 0, sgst: 0, igst: 0 };
  }
  const scale = total / estimated;
  taxable *= scale;
  tax *= scale;
  if (parent?.inter_state) return { taxable, cgst: 0, sgst: 0, igst: tax };
  return { taxable, cgst: tax / 2, sgst: tax / 2, igst: 0 };
}

export async function loadReport(
  // The real Supabase client; typed loosely here to keep the range-loop
  // query builders simple. Callers pass createClient() from lib/supabase/server.
  supabase: unknown,
  from: string,
  to: string
): Promise<ReportData> {
  const sb = supabase as unknown as {
    from: (table: string) => {
      select: (cols: string) => Record<string, (...args: unknown[]) => unknown>;
    };
  };

  const [invoicesRes, creditRes, expensesRes, collectionsRes] = await Promise.all([
    // Invoices dated in range (sales / GST).
    fetchAll<ReportInvoice>((f, t) => {
      const q = sb.from("invoices").select(
        "id,no,date,customer_name,customer_gstin,customer_state,inter_state,no_tax,taxable,cgst,sgst,igst,round,total,paid,payments,pay_mode"
      ) as unknown as {
        gte: (c: string, v: string) => typeof q;
        lte: (c: string, v: string) => typeof q;
        order: (c: string, o: { ascending: boolean }) => {
          range: (a: number, b: number) => PromiseLike<{ data: ReportInvoice[] | null; error: { message: string } | null }>;
        };
      };
      return q.gte("date", from).lte("date", to).order("date", { ascending: false }).range(f, t);
    }),
    fetchCreditNotes(supabase as unknown as Parameters<typeof fetchCreditNotes>[0], { from, to }),
    // Expenses in range.
    fetchAll<{ amount: number }>((f, t) => {
      const q = sb.from("expenses").select("amount") as unknown as {
        gte: (c: string, v: string) => typeof q;
        lte: (c: string, v: string) => typeof q;
        order: (c: string, o: { ascending: boolean }) => {
          range: (a: number, b: number) => PromiseLike<{ data: { amount: number }[] | null; error: { message: string } | null }>;
        };
      };
      return q.gte("date", from).lte("date", to).order("date", { ascending: false }).range(f, t);
    }),
    // All invoices with payments, to count collections by payment date
    // (a due collected in range may belong to an older invoice).
    fetchAll<{ paid: number; payments: Payment[]; pay_mode: string; date: string }>((f, t) => {
      const q = sb.from("invoices").select("paid,payments,pay_mode,date") as unknown as {
        order: (c: string, o: { ascending: boolean }) => {
          range: (a: number, b: number) => PromiseLike<{
            data: { paid: number; payments: Payment[]; pay_mode: string; date: string }[] | null;
            error: { message: string } | null;
          }>;
        };
      };
      return q.order("date", { ascending: false }).range(f, t);
    }),
  ]);

  const invoices = invoicesRes.rows;
  const byId = new Map(invoices.map((i) => [i.id, i]));
  // Parent invoice may sit outside the range; split then assumes intra-state.
  let creditTaxable = 0, creditCgst = 0, creditSgst = 0, creditIgst = 0;
  for (const cn of creditRes.rows) {
    const split = creditNoteSplit(cn, byId.get(cn.invoice_id));
    creditTaxable += split.taxable;
    creditCgst += split.cgst;
    creditSgst += split.sgst;
    creditIgst += split.igst;
  }

  const sum = (fn: (i: ReportInvoice) => number) => invoices.reduce((s, i) => s + (fn(i) || 0), 0);
  const taxable = sum((i) => i.taxable);
  const cgst = sum((i) => i.cgst);
  const sgst = sum((i) => i.sgst);
  const igst = sum((i) => i.igst);
  const roundOff = sum((i) => i.round);
  const total = sum((i) => i.total);
  const creditTotal = creditRes.rows.reduce((s, cn) => s + (cn.total || 0), 0);

  // Collected in range = payments whose payment date falls in range.
  // Legacy invoices with paid>0 but no payments[] count on their invoice date.
  let collected = 0;
  const byMode: Record<string, number> = {};
  for (const inv of collectionsRes.rows) {
    const pays = inv.payments || [];
    if (pays.length) {
      for (const p of pays) {
        if (p.date >= from && p.date <= to && p.amount > 0) {
          collected += p.amount;
          byMode[p.mode] = (byMode[p.mode] || 0) + p.amount;
        }
      }
    } else if ((inv.paid || 0) > 0 && inv.date >= from && inv.date <= to) {
      collected += inv.paid;
      byMode[inv.pay_mode] = (byMode[inv.pay_mode] || 0) + inv.paid;
    }
  }

  const expensesTotal = expensesRes.rows.reduce((s, e) => s + (e.amount || 0), 0);
  const expensesMissing =
    expensesRes.error && expensesRes.error.message.toLowerCase().includes("does not exist");

  return {
    invoices,
    creditNotes: creditRes.rows,
    invoiceError: invoicesRes.error || collectionsRes.error,
    creditError: creditRes.error,
    expensesError: expensesMissing ? null : expensesRes.error,
    taxable, cgst, sgst, igst, roundOff, total,
    creditTotal, creditTaxable, creditCgst, creditSgst, creditIgst,
    netTaxable: taxable - creditTaxable,
    netCgst: cgst - creditCgst,
    netSgst: sgst - creditSgst,
    netIgst: igst - creditIgst,
    netTotal: total - creditTotal,
    collected,
    byMode,
    expensesTotal,
  };
}

