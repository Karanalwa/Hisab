import { createClient } from "@/lib/supabase/server";
import { money, fmtDate, invoiceStatus, invoiceDue, DUE_EPS } from "@/lib/gst";
import { fetchAll, fetchCreditNotes, creditTotalsByInvoice } from "@/lib/fetchAll";
import DbError from "@/components/DbError";
import Pagination from "@/components/Pagination";
import DeleteInvoiceButton from "./DeleteInvoiceButton";
import type { InvoiceItem } from "@/lib/types";
import Link from "next/link";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;
const STATUSES = ["Paid", "Partial", "Unpaid"] as const;

type InvoiceLite = {
  id: string;
  no: string;
  date: string;
  customer_name: string;
  items: InvoiceItem[];
  total: number;
  paid: number;
  pay_mode: string;
};

const pill = (s: string) =>
  s === "Paid" ? "pill pill-paid" : s === "Partial" ? "pill pill-partial" : "pill pill-unpaid";

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; from?: string; to?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const q = (sp.q || "").trim();
  const status = STATUSES.includes(sp.status as (typeof STATUSES)[number]) ? sp.status! : "";
  const from = sp.from || "";
  const to = sp.to || "";
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);

  const supabase = await createClient();
  // Search/date filters run in the DB; status depends on credit notes, so it
  // is applied after fetching (range-looped) and then paginated in memory.
  const [invoicesRes, creditRes] = await Promise.all([
    fetchAll<InvoiceLite>((f, t) => {
      let query = supabase
        .from("invoices")
        .select("id,no,date,customer_name,items,total,paid,pay_mode")
        .order("date", { ascending: false })
        .order("created_at", { ascending: false });
      if (from) query = query.gte("date", from);
      if (to) query = query.lte("date", to);
      if (q) {
        const safe = q.replace(/[%_,()]/g, " ").trim();
        if (safe) query = query.or(`no.ilike.%${safe}%,customer_name.ilike.%${safe}%`);
      }
      return query.range(f, t);
    }),
    fetchCreditNotes(supabase),
  ]);

  const creditByInvoice = creditTotalsByInvoice(creditRes.rows);
  const withStatus = invoicesRes.rows.map((i) => {
    const creditTotal = creditByInvoice.get(i.id) || 0;
    return { ...i, creditTotal, status: invoiceStatus(i, creditTotal), due: invoiceDue(i, creditTotal) };
  });
  const filtered = status ? withStatus.filter((i) => i.status === status) : withStatus;
  const total = filtered.length;
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const hasFilters = Boolean(q || status || from || to);

  return (
    <div className="animate-fade-in">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4, letterSpacing: -0.3 }}>Invoices</h2>
          <p style={{ color: "var(--mut)", fontSize: 13.5 }}>
            {total} {total === 1 ? "invoice" : "invoices"}{hasFilters ? " matching filters" : " total"}
          </p>
        </div>
        <Link href="/billing" className="btn btn-primary" style={{ textDecoration: "none" }}>
          + New Invoice
          <kbd style={{ fontSize: 10, fontWeight: 800, background: "rgba(255,255,255,.25)", borderRadius: 5, padding: "1px 6px" }}>N</kbd>
        </Link>
      </div>

      <DbError error={invoicesRes.error} what="Invoices" />
      <DbError error={creditRes.error} what="Credit notes" />

      <form method="get" className="card filter-bar" style={{ padding: "16px 22px", marginBottom: 20 }} aria-label="Filter invoices">
        <div style={{ flex: "2 1 200px" }}>
          <label className="fld" htmlFor="inv-q">Search invoice no. or customer</label>
          <input className="inp" id="inv-q" name="q" type="search" defaultValue={q} placeholder="INV-0001 or customer name…" />
        </div>
        <div>
          <label className="fld" htmlFor="inv-status">Status</label>
          <select className="inp" id="inv-status" name="status" defaultValue={status}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="fld" htmlFor="inv-from">From</label>
          <input className="inp" id="inv-from" type="date" name="from" defaultValue={from} />
        </div>
        <div>
          <label className="fld" htmlFor="inv-to">To</label>
          <input className="inp" id="inv-to" type="date" name="to" defaultValue={to} />
        </div>
        <button className="btn btn-primary" type="submit">Apply</button>
        {hasFilters && (
          <a href="/invoices" className="btn" style={{ textDecoration: "none" }}>Clear</a>
        )}
      </form>

      <div className="card" style={{ padding: "18px 22px" }}>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Items</th><th className="r">Total</th><th className="r">Due</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {pageRows.map((i) => {
                const itemCount = (i.items || []).length;
                return (
                  <tr key={i.id}>
                    <td style={{ fontWeight: 700, color: "var(--txt)" }}>{i.no}</td>
                    <td style={{ color: "var(--mut)" }}>{fmtDate(i.date)}</td>
                    <td style={{ color: "var(--mut)" }}>{i.customer_name}</td>
                    <td style={{ color: "var(--mut)" }}>{itemCount} {itemCount === 1 ? "product" : "products"}</td>
                    <td className="r" style={{ fontWeight: 700 }}>{money(i.total)}</td>
                    <td className="r" style={{ color: i.due > DUE_EPS ? "var(--red)" : "var(--mut)", fontWeight: 700 }}>
                      {money(Math.max(0, i.due))}
                    </td>
                    <td><span className={pill(i.status)}>{i.status}</span></td>
                    <td className="r" style={{ whiteSpace: "nowrap" }}>
                      <Link href={`/invoices/${i.id}/print`} className="btn btn-sm" style={{ textDecoration: "none" }}>View</Link>{" "}
                      <Link href={`/invoices/${i.id}/edit`} className="btn btn-sm" style={{ textDecoration: "none" }}>Edit</Link>{" "}
                      <DeleteInvoiceButton id={i.id} no={i.no} />
                    </td>
                  </tr>
                );
              })}
              {!pageRows.length && (
                <tr><td colSpan={8} style={{ color: "var(--mut)", padding: "20px 12px" }}>
                  {hasFilters ? "No invoices match these filters." : (
                    <>No invoices yet. <Link href="/billing" style={{ color: "var(--brand)", fontWeight: 800 }}>Create your first bill →</Link></>
                  )}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          basePath="/invoices"
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          params={{ q: q || undefined, status: status || undefined, from: from || undefined, to: to || undefined }}
        />
      </div>
    </div>
  );
}
