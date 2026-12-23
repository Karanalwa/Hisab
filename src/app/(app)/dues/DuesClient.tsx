"use client";
import { useState, useRef } from "react";
import { addPayment } from "@/actions/invoices";
import { money, fmtDate, invoiceDue, todayISO } from "@/lib/gst";
import { Modal, Toast, useToast, FormError } from "@/components/ui";
import type { Payment } from "@/lib/types";

export type DueInvoice = {
  id: string;
  no: string;
  date: string;
  customer_name: string;
  total: number;
  paid: number;
  payments: Payment[];
  creditTotal: number;
};

export default function DuesClient({ invoices }: { invoices: DueInvoice[] }) {
  const [active, setActive] = useState<DueInvoice | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // synchronous double-submit guard (state updates are async)
  const [err, setErr] = useState("");
  const [toast, showToast] = useToast();
  const totalDue = invoices.reduce((s, i) => s + invoiceDue(i, i.creditTotal), 0);

  async function submit(fd: FormData) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr("");
    try {
      const res = await addPayment(fd);
      if (res?.error) { setErr(res.error); return; }
      setActive(null);
      showToast("Payment recorded.");
    } catch (e) {
      setErr((e as Error).message || "Could not record the payment.");
    } finally {
      busyRef.current = false; setBusy(false);
    }
  }

  const activeDue = active ? invoiceDue(active, active.creditTotal) : 0;

  return (
    <div className="animate-fade-in">
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4, letterSpacing: -0.3 }}>Dues &amp; Payments</h2>
        <p style={{ color: "var(--mut)", fontSize: 13.5 }}>
          {invoices.length} unpaid {invoices.length === 1 ? "invoice" : "invoices"} ·{" "}
          <b style={{ color: "var(--red)" }}>{money(totalDue)}</b> outstanding
          <span style={{ color: "var(--mut)" }}> (after credit notes)</span>
        </p>
      </div>

      <div className="card" style={{ padding: "18px 22px" }}>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th className="r">Total</th><th className="r">Paid</th><th className="r">Returns</th><th className="r">Due</th><th></th></tr></thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.id}>
                  <td style={{ fontWeight: 700, color: "var(--txt)" }}>{i.no}</td>
                  <td style={{ color: "var(--mut)" }}>{fmtDate(i.date)}</td>
                  <td style={{ color: "var(--mut)" }}>{i.customer_name}</td>
                  <td className="r" style={{ fontWeight: 600 }}>{money(i.total)}</td>
                  <td className="r" style={{ color: "var(--mut)" }}>{money(i.paid)}</td>
                  <td className="r" style={{ color: "var(--mut)" }}>{i.creditTotal > 0 ? "− " + money(i.creditTotal) : "—"}</td>
                  <td className="r" style={{ color: "var(--red)", fontWeight: 700 }}>{money(invoiceDue(i, i.creditTotal))}</td>
                  <td className="r">
                    <button className="btn btn-sm btn-green" onClick={() => { setActive(i); setErr(""); }}>
                      Record Payment
                    </button>
                  </td>
                </tr>
              ))}
              {!invoices.length && <tr><td colSpan={8} style={{ color: "var(--mut)", padding: "20px 12px" }}>No outstanding dues — everyone has paid.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {active && (
        <Modal title="Record Payment" onClose={() => !busy && setActive(null)}>
          <p style={{ fontSize: 13.5, color: "var(--mut)", marginBottom: 16 }}>
            <b style={{ color: "var(--txt)" }}>{active.no}</b> — {active.customer_name}<br />
            Total {money(active.total)} · Paid {money(active.paid)}
            {active.creditTotal > 0 ? <> · Returns − {money(active.creditTotal)}</> : null}
            {" · "}<b style={{ color: "var(--red)" }}>Due {money(activeDue)}</b>
          </p>
          <form action={submit}>
            <input type="hidden" name="invoice_id" value={active.id} />
            <FormError msg={err} />
            <div className="row-2">
              <div>
                <label className="fld" htmlFor="pay-amount">Amount (₹)</label>
                <input
                  className="inp" id="pay-amount" name="amount" type="number" step="any"
                  min={0.01} max={activeDue.toFixed(2)}
                  defaultValue={activeDue.toFixed(2)} required autoFocus
                />
                <p style={{ fontSize: 12, color: "var(--mut)", marginTop: 6 }}>
                  Maximum {money(activeDue)} — overpayments are not accepted.
                </p>
              </div>
              <div>
                <label className="fld" htmlFor="pay-mode">Mode</label>
                <select className="inp" id="pay-mode" name="mode" defaultValue="Cash">
                  <option>Cash</option><option>UPI</option><option>Card</option><option>Cheque</option>
                </select>
              </div>
            </div>
            <div style={{ marginTop: 14 }}>
              <label className="fld" htmlFor="pay-date">Date</label>
              <input className="inp" id="pay-date" name="date" type="date" defaultValue={todayISO()} max={todayISO()} />
            </div>
            {active.payments?.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <span className="fld">Payment history</span>
                <div className="tbl-wrap">
                  <table className="tbl" style={{ fontSize: 12 }}>
                    <tbody>
                      {active.payments.map((p, k) => (
                        <tr key={k}>
                          <td style={{ color: "var(--mut)" }}>{fmtDate(p.date)}</td>
                          <td style={{ color: "var(--mut)" }}>{p.mode}</td>
                          <td className="r" style={{ fontWeight: 700 }}>{money(p.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <div style={{ display: "flex", gap: 10, marginTop: 18, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button type="button" className="btn" onClick={() => setActive(null)} disabled={busy}>Cancel</button>
              <button type="submit" className="btn btn-green" disabled={busy} aria-busy={busy}>
                {busy ? "Saving…" : "Save Payment"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      <Toast msg={toast.msg} kind={toast.kind} />
    </div>
  );
}
