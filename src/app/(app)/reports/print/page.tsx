import { createClient } from "@/lib/supabase/server";
import { money, fmtDate } from "@/lib/gst";
import DbError from "@/components/DbError";
import { loadReport } from "../reportData";

export const dynamic = "force-dynamic";

export default async function ReportsPrint({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const sp = await searchParams;
  const from = sp.from || "2000-01-01";
  const to = sp.to || "2099-12-31";

  const supabase = await createClient();
  const r = await loadReport(supabase, from, to);
  const list = r.invoices;

  const cards = [
    { l: "Invoices", v: String(list.length), c: "#0ea5e9" },
    { l: "Taxable (net)", v: money(r.netTaxable), c: "#6366f1" },
    { l: "Total Sales (net)", v: money(r.netTotal), c: "#10b981" },
    { l: "Collected in range", v: money(r.collected), c: "#0ea5e9" },
    { l: "CGST (net)", v: money(r.netCgst), c: "#f59e0b" },
    { l: "SGST (net)", v: money(r.netSgst), c: "#f59e0b" },
    { l: "IGST (net)", v: money(r.netIgst), c: "#ef4444" },
    { l: "Total GST (net)", v: money(r.netCgst + r.netSgst + r.netIgst), c: "#6366f1" },
    { l: "Round Off", v: money(r.roundOff), c: "#64748b" },
    { l: "Credit Notes", v: money(r.creditTotal), c: "#ef4444" },
    { l: "Expenses", v: money(r.expensesTotal), c: "#ef4444" },
  ];

  return (
    <div className="animate-fade-in">
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "30px 20px" }}>
        <DbError error={r.invoiceError} what="Invoices" />
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>Sales &amp; GST Report</h2>
          <p style={{ color: "var(--mut)", fontSize: 13 }}>
            {sp.from || sp.to ? `${fmtDate(from)} — ${fmtDate(to)}` : "All time"} · {list.length}{" "}
            {list.length === 1 ? "invoice" : "invoices"}
            {r.creditNotes.length ? ` · ${r.creditNotes.length} credit ${r.creditNotes.length === 1 ? "note" : "notes"}` : ""}
          </p>
          <p style={{ color: "var(--mut)", fontSize: 12, marginTop: 6 }}>
            Net figures subtract credit notes in range. Collected counts payments by receipt date.
          </p>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(160px,1fr))", gap: 12, marginBottom: 24 }}>
          {cards.map((c) => (
            <div key={c.l} style={{ padding: 14, border: "1px solid var(--line)", borderRadius: 10 }}>
              <div style={{ fontSize: 11, color: "var(--mut)", textTransform: "uppercase", fontWeight: 700, letterSpacing: ".5px" }}>{c.l}</div>
              <div style={{ fontSize: 18, fontWeight: 800, marginTop: 6, color: c.c }}>{c.v}</div>
            </div>
          ))}
        </div>

        <div className="tbl-wrap">
          <table className="tbl" style={{ fontSize: 12 }}>
            <thead>
              <tr>
                <th>Invoice</th><th>Date</th><th>Customer</th><th className="r">Taxable</th>
                <th className="r">CGST</th><th className="r">SGST</th><th className="r">IGST</th>
                <th className="r">Round</th><th className="r">Total</th><th>Mode</th>
              </tr>
            </thead>
            <tbody>
              {list.map((i) => (
                <tr key={i.id}>
                  <td style={{ fontWeight: 700 }}>{i.no}</td>
                  <td style={{ color: "var(--mut)" }}>{fmtDate(i.date)}</td>
                  <td style={{ color: "var(--mut)" }}>{i.customer_name}</td>
                  <td className="r" style={{ fontWeight: 600 }}>{money(i.taxable)}</td>
                  <td className="r" style={{ fontWeight: 600 }}>{money(i.cgst)}</td>
                  <td className="r" style={{ fontWeight: 600 }}>{money(i.sgst)}</td>
                  <td className="r" style={{ fontWeight: 600 }}>{money(i.igst)}</td>
                  <td className="r" style={{ color: "var(--mut)" }}>{money(i.round)}</td>
                  <td className="r" style={{ fontWeight: 700 }}>{money(i.total)}</td>
                  <td><span className="pill pill-info">{i.pay_mode}</span></td>
                </tr>
              ))}
              {r.creditNotes.map((cn) => (
                <tr key={cn.id}>
                  <td style={{ fontWeight: 700, color: "var(--red)" }}>{cn.no || "Credit note"}</td>
                  <td style={{ color: "var(--mut)" }}>{fmtDate(cn.date)}</td>
                  <td style={{ color: "var(--mut)" }}>{cn.reason || "Return"}</td>
                  <td className="r" colSpan={5} style={{ color: "var(--mut)" }}>Credit note</td>
                  <td className="r" style={{ fontWeight: 700, color: "var(--red)" }}>− {money(cn.total)}</td>
                  <td><span className="pill pill-unpaid">Return</span></td>
                </tr>
              ))}
              {!list.length && !r.creditNotes.length && (
                <tr><td colSpan={10} style={{ color: "var(--mut)", padding: "20px 12px" }}>No invoices in range.</td></tr>
              )}
            </tbody>
            <tfoot>
              <tr style={{ borderTop: "2px solid var(--line)", fontWeight: 800 }}>
                <td colSpan={3} style={{ paddingTop: 10 }}>Net total</td>
                <td className="r" style={{ paddingTop: 10 }}>{money(r.netTaxable)}</td>
                <td className="r" style={{ paddingTop: 10 }}>{money(r.netCgst)}</td>
                <td className="r" style={{ paddingTop: 10 }}>{money(r.netSgst)}</td>
                <td className="r" style={{ paddingTop: 10 }}>{money(r.netIgst)}</td>
                <td className="r" style={{ paddingTop: 10 }}>{money(r.roundOff)}</td>
                <td className="r" style={{ paddingTop: 10 }}>{money(r.netTotal)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <script dangerouslySetInnerHTML={{ __html: `setTimeout(() => window.print(), 400);` }} />
    </div>
  );
}
