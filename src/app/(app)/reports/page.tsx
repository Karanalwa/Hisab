import { createClient } from "@/lib/supabase/server";
import { money, fmtDate, todayISO } from "@/lib/gst";
import DbError from "@/components/DbError";
import ReportsExport from "./ReportsExport";
import { loadReport } from "./reportData";
import Link from "next/link";

export const dynamic = "force-dynamic";

function presets(today: string) {
  const [y, m] = today.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  const monthStart = `${y}-${pad(m)}-01`;
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  const prevStart = `${prevY}-${pad(prevM)}-01`;
  const prevEnd = `${prevY}-${pad(prevM)}-${pad(new Date(Date.UTC(prevY, prevM, 0)).getUTCDate())}`;
  // Indian financial year starts 1 April.
  const fyStartYear = m >= 4 ? y : y - 1;
  return [
    { label: "Today", from: today, to: today },
    { label: "This month", from: monthStart, to: today },
    { label: "Last month", from: prevStart, to: prevEnd },
    { label: "This FY", from: `${fyStartYear}-04-01`, to: today },
    { label: "All time", from: "", to: "" },
  ];
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const sp = await searchParams;
  const from = sp.from || "2000-01-01";
  const to = sp.to || "2099-12-31";
  const today = todayISO();

  const supabase = await createClient();
  const r = await loadReport(supabase, from, to);
  const list = r.invoices;

  const cards = [
    { l: "Invoices", v: String(list.length), c: "#0ea5e9", s: "#e0f2fe" },
    { l: "Taxable Value (net)", v: money(r.netTaxable), c: "#6366f1", s: "#e0e7ff" },
    { l: "Total Sales (net of returns)", v: money(r.netTotal), c: "#10b981", s: "#d1fae5" },
    { l: "Collected in range", v: money(r.collected), c: "#0ea5e9", s: "#e0f2fe" },
    { l: "CGST (net)", v: money(r.netCgst), c: "#f59e0b", s: "#fef3c7" },
    { l: "SGST (net)", v: money(r.netSgst), c: "#f59e0b", s: "#fef3c7" },
    { l: "IGST (net)", v: money(r.netIgst), c: "#ef4444", s: "#fee2e2" },
    { l: "Total GST (net)", v: money(r.netCgst + r.netSgst + r.netIgst), c: "#6366f1", s: "#e0e7ff" },
    { l: "Round Off", v: money(r.roundOff), c: "#64748b", s: "#f1f5f9" },
    { l: "Credit Notes", v: money(r.creditTotal), c: "#ef4444", s: "#fee2e2" },
    { l: "Expenses in range", v: money(r.expensesTotal), c: "#ef4444", s: "#fee2e2" },
  ];

  return (
    <div className="animate-fade-in">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 22 }}>
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4, letterSpacing: -0.3 }}>Reports</h2>
          <p style={{ color: "var(--mut)", fontSize: 13.5 }}>
            Sales &amp; GST summary, ready for filing
            {sp.from || sp.to ? ` · ${fmtDate(from)} — ${fmtDate(to)}` : " · all time"}
          </p>
        </div>
        <ReportsExport
          invoices={list}
          creditNotes={r.creditNotes}
          summary={r}
          from={sp.from || ""}
          to={sp.to || ""}
        />
      </div>

      <DbError error={r.invoiceError} what="Invoices" />
      <DbError error={r.creditError} what="Credit notes" />
      <DbError error={r.expensesError} what="Expenses" />

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }} role="group" aria-label="Date presets">
        {presets(today).map((p) => {
          const active = (sp.from || "") === p.from && (sp.to || "") === p.to;
          const href = p.from ? `/reports?from=${p.from}&to=${p.to}` : "/reports";
          return (
            <Link
              key={p.label}
              href={href}
              className="btn btn-sm"
              aria-current={active ? "true" : undefined}
              style={{
                textDecoration: "none",
                ...(active
                  ? { background: "var(--brand-soft)", borderColor: "var(--brand)", color: "var(--brand)", fontWeight: 800 }
                  : {}),
              }}
            >
              {p.label}
            </Link>
          );
        })}
      </div>

      <form method="get" className="card filter-bar" style={{ padding: "16px 22px", marginBottom: 20 }} aria-label="Report date range">
        <div>
          <label className="fld" htmlFor="rep-from">From</label>
          <input className="inp" id="rep-from" type="date" name="from" defaultValue={sp.from || ""} />
        </div>
        <div>
          <label className="fld" htmlFor="rep-to">To</label>
          <input className="inp" id="rep-to" type="date" name="to" defaultValue={sp.to || ""} />
        </div>
        <button className="btn btn-primary" type="submit">Apply</button>
      </form>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(170px,1fr))", gap: 14, marginBottom: 20 }}>
        {cards.map((c) => (
          <div key={c.l} className="card card-hover" style={{ padding: 18 }}>
            <div style={{ fontSize: 11.5, color: "var(--mut)", textTransform: "uppercase", fontWeight: 700, letterSpacing: ".5px" }}>{c.l}</div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 6, letterSpacing: -0.3, color: c.c }}>{c.v}</div>
          </div>
        ))}
      </div>

      <p style={{ fontSize: 12.5, color: "var(--mut)", marginBottom: 20, lineHeight: 1.6 }}>
        How to read this: <b>net</b> figures subtract credit notes dated in the range (their
        taxable/GST split is estimated from the returned items). <b>Collected</b> counts
        payments by the date they were received, so a due collected now for an older invoice
        counts here. Taxable + GST + round-off = invoice total.
      </p>

      <div className="grid-2 rev">
        <div className="card" style={{ padding: "18px 22px" }}>
          <h3 style={{ fontWeight: 800, marginBottom: 14, fontSize: 15 }}>Collected by Payment Mode</h3>
          <div className="tbl-wrap">
            <table className="tbl">
              <tbody>
                {Object.entries(r.byMode).sort((a, b) => b[1] - a[1]).map(([m, v]) => (
                  <tr key={m}><td style={{ fontWeight: 600 }}>{m}</td><td className="r" style={{ fontWeight: 700 }}>{money(v)}</td></tr>
                ))}
                {!Object.keys(r.byMode).length && <tr><td style={{ color: "var(--mut)", padding: "16px 12px" }}>No collections in range.</td></tr>}
              </tbody>
            </table>
          </div>

          <h3 style={{ fontWeight: 800, margin: "22px 0 14px", fontSize: 15 }}>Summary</h3>
          <div className="tbl-wrap">
            <table className="tbl">
              <tbody>
                <tr><td>Taxable value (invoices)</td><td className="r" style={{ fontWeight: 600 }}>{money(r.taxable)}</td></tr>
                <tr><td>CGST</td><td className="r" style={{ fontWeight: 600 }}>{money(r.cgst)}</td></tr>
                <tr><td>SGST</td><td className="r" style={{ fontWeight: 600 }}>{money(r.sgst)}</td></tr>
                <tr><td>IGST</td><td className="r" style={{ fontWeight: 600 }}>{money(r.igst)}</td></tr>
                <tr><td>Round off</td><td className="r" style={{ fontWeight: 600 }}>{money(r.roundOff)}</td></tr>
                <tr><td style={{ fontWeight: 700 }}>Total sales</td><td className="r" style={{ fontWeight: 800 }}>{money(r.total)}</td></tr>
                <tr><td>Less: credit notes</td><td className="r" style={{ fontWeight: 600, color: "var(--red)" }}>− {money(r.creditTotal)}</td></tr>
                <tr><td style={{ fontWeight: 700 }}>Net sales</td><td className="r" style={{ fontWeight: 800 }}>{money(r.netTotal)}</td></tr>
                <tr><td>Collected in range</td><td className="r" style={{ fontWeight: 600 }}>{money(r.collected)}</td></tr>
                <tr><td>Expenses in range</td><td className="r" style={{ fontWeight: 600 }}>{money(r.expensesTotal)}</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="card" style={{ padding: "18px 22px" }}>
          <h3 style={{ fontWeight: 800, marginBottom: 14, fontSize: 15 }}>Invoice Register</h3>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th className="r">Taxable</th><th className="r">GST</th><th className="r">Round</th><th className="r">Total</th></tr></thead>
              <tbody>
                {list.map((i) => (
                  <tr key={i.id}>
                    <td style={{ fontWeight: 700, color: "var(--txt)" }}>{i.no}</td>
                    <td style={{ color: "var(--mut)" }}>{fmtDate(i.date)}</td>
                    <td style={{ color: "var(--mut)" }}>{i.customer_name}</td>
                    <td className="r" style={{ fontWeight: 600 }}>{money(i.taxable)}</td>
                    <td className="r" style={{ fontWeight: 600 }}>{money((i.cgst || 0) + (i.sgst || 0) + (i.igst || 0))}</td>
                    <td className="r" style={{ color: "var(--mut)" }}>{money(i.round)}</td>
                    <td className="r" style={{ fontWeight: 700 }}>{money(i.total)}</td>
                  </tr>
                ))}
                {r.creditNotes.map((cn) => (
                  <tr key={cn.id}>
                    <td style={{ fontWeight: 700, color: "var(--red)" }}>{cn.no || "Credit note"}</td>
                    <td style={{ color: "var(--mut)" }}>{fmtDate(cn.date)}</td>
                    <td style={{ color: "var(--mut)" }}>{cn.reason || "Return"}</td>
                    <td className="r" style={{ color: "var(--mut)" }}>—</td>
                    <td className="r" style={{ color: "var(--mut)" }}>—</td>
                    <td className="r" style={{ color: "var(--mut)" }}>—</td>
                    <td className="r" style={{ fontWeight: 700, color: "var(--red)" }}>− {money(cn.total)}</td>
                  </tr>
                ))}
                {!list.length && !r.creditNotes.length && (
                  <tr><td colSpan={7} style={{ color: "var(--mut)", padding: "16px 12px" }}>No invoices in range.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
