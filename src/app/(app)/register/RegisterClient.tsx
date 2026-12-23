"use client";
import { useMemo, useState, useRef } from "react";
import { saveCashRegister } from "@/actions/cashRegister";
import { money } from "@/lib/gst";
import { Toast, useToast, FormError } from "@/components/ui";
import DatePicker from "./_client/DatePicker";

export type RegisterSummary = {
  date: string;
  cashSales: number; // cash received for invoices dated this day
  dueCollections: number; // cash received this day for older invoices
  upiCollected: number;
  cardCollected: number;
  otherCollected: number;
  creditSales: number; // billed on credit this day (not cash)
  totalBilled: number;
  returns: number; // credit notes dated this day (assumed cash refunds)
  expensesTable: number; // expenses recorded in Expenses for this day
  expensesTableCount: number;
  purchases: number; // purchases (cost × qty) dated this day
  purchasesCount: number;
};

export default function RegisterClient({
  summary,
  opening: openingInit,
  manualExpenses,
  closing: closingInit,
  notes,
  missingTable,
}: {
  summary: RegisterSummary;
  opening: number;
  manualExpenses: number;
  closing: number;
  notes: string;
  missingTable: boolean;
}) {
  const [opening, setOpening] = useState(String(openingInit || ""));
  const [expensesField, setExpensesField] = useState(String(manualExpenses || ""));
  const [closing, setClosing] = useState(String(closingInit || ""));
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // synchronous double-submit guard (state updates are async)
  const [err, setErr] = useState("");
  const [toast, showToast] = useToast();

  const useTableExpenses = summary.expensesTableCount > 0;
  const num = (s: string) => parseFloat(s) || 0;

  const expected = useMemo(() => {
    const cashIn = summary.cashSales + summary.dueCollections;
    const expensesOut = useTableExpenses ? summary.expensesTable : num(expensesField);
    return num(opening) + cashIn - summary.returns - expensesOut - summary.purchases;
  }, [opening, expensesField, summary, useTableExpenses]);

  const counted = num(closing);
  const diff = counted - expected;

  async function submit(fd: FormData) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr("");
    try {
      const res = await saveCashRegister(fd);
      if (res?.error) { setErr(res.error); return; }
      showToast("Register entry saved.");
    } catch (e) {
      setErr((e as Error).message || "Could not save the register entry.");
    } finally {
      busyRef.current = false; setBusy(false);
    }
  }

  const lines: { label: string; value: number; sign: "+" | "−" | ""; bold?: boolean; hint?: string }[] = [
    { label: "Opening cash", value: num(opening), sign: "" },
    { label: "Cash sales (today's bills, paid in cash)", value: summary.cashSales, sign: "+" },
    { label: "Due collections (cash for older bills)", value: summary.dueCollections, sign: "+" },
    { label: "Returns / refunds (credit notes, assumed cash)", value: summary.returns, sign: "−" },
    {
      label: useTableExpenses
        ? `Expenses (from Expenses, ${summary.expensesTableCount} ${summary.expensesTableCount === 1 ? "entry" : "entries"})`
        : "Expenses / payouts (manual entry below)",
      value: useTableExpenses ? summary.expensesTable : num(expensesField),
      sign: "−",
    },
    {
      label: `Purchases (${summary.purchasesCount} ${summary.purchasesCount === 1 ? "entry" : "entries"}, cost × qty)`,
      value: summary.purchases,
      sign: "−",
      hint: "Counted as cash out. If you bought on credit, adjust the counted closing note.",
    },
    { label: "Expected closing cash", value: expected, sign: "", bold: true },
  ];

  return (
    <>
      <form action={submit} className="card" style={{ padding: "22px 24px", marginBottom: 20 }}>
        <input type="hidden" name="date" value={summary.date} />
        <FormError msg={err} />
        <div style={{ display: "flex", gap: 14, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 20 }}>
          <div>
            <label className="fld" htmlFor="register-date">Date</label>
            <DatePicker defaultValue={summary.date} />
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(160px,1fr))", gap: 14, marginBottom: 20 }}>
          <SummaryCard label="Cash collected" value={money(summary.cashSales + summary.dueCollections)} color="var(--green)" />
          <SummaryCard label="UPI collected" value={money(summary.upiCollected)} color="var(--brand)" />
          <SummaryCard label="Card collected" value={money(summary.cardCollected)} color="#6366f1" />
          <SummaryCard label="Billed on credit" value={money(summary.creditSales)} color="var(--amber)" />
          <SummaryCard label="Total billed" value={money(summary.totalBilled)} color="var(--txt)" />
          <SummaryCard label="Returns" value={money(summary.returns)} color="var(--red)" />
        </div>

        <div className="card" style={{ padding: "16px 18px", marginBottom: 20, background: "var(--bg)" }}>
          <h3 style={{ fontWeight: 800, fontSize: 14, marginBottom: 12 }}>Expected cash in drawer</h3>
          <table className="tbl" style={{ fontSize: 13 }}>
            <tbody>
              {lines.map((l) => (
                <tr key={l.label} style={l.bold ? { borderTop: "2px solid var(--line)" } : undefined}>
                  <td style={{ fontWeight: l.bold ? 800 : 500, color: "var(--txt)" }}>
                    {l.label}
                    {l.hint && <div style={{ fontSize: 11.5, color: "var(--mut)", fontWeight: 400 }}>{l.hint}</div>}
                  </td>
                  <td className="r" style={{ fontWeight: l.bold ? 800 : 600, whiteSpace: "nowrap" }}>
                    {l.sign ? `${l.sign} ` : ""}{money(Math.abs(l.value))}
                  </td>
                </tr>
              ))}
              <tr>
                <td style={{ fontWeight: 600 }}>Counted closing (your entry below)</td>
                <td className="r" style={{ fontWeight: 700 }}>{closing === "" ? "—" : money(counted)}</td>
              </tr>
              {closing !== "" && (
                <tr>
                  <td style={{ fontWeight: 700 }}>Difference</td>
                  <td
                    className="r"
                    style={{ fontWeight: 800, color: Math.abs(diff) < 0.5 ? "var(--green)" : "var(--red)" }}
                  >
                    {Math.abs(diff) < 0.5 ? "Balanced ✓" : `${diff > 0 ? "+" : "−"} ${money(Math.abs(diff))}`}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="row-3" style={{ marginBottom: 14 }}>
          <div>
            <label className="fld" htmlFor="reg-opening">Opening Cash (₹)</label>
            <input
              className="inp" id="reg-opening" name="opening" type="number" step="any" min={0}
              value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0.00"
            />
          </div>
          <div>
            <label className="fld" htmlFor="reg-expenses">
              Expenses / Payouts (₹){useTableExpenses ? " — from Expenses" : ""}
            </label>
            <input
              className="inp" id="reg-expenses" name="expenses" type="number" step="any" min={0}
              value={useTableExpenses ? String(summary.expensesTable) : expensesField}
              onChange={(e) => setExpensesField(e.target.value)}
              readOnly={useTableExpenses}
              placeholder="0.00"
              title={useTableExpenses ? "Taken from the Expenses page for this date to avoid double counting" : undefined}
            />
            {useTableExpenses && (
              <p style={{ fontSize: 12, color: "var(--mut)", marginTop: 6 }}>
                Using Expenses entries for this date, so they are not counted twice.
              </p>
            )}
          </div>
          <div>
            <label className="fld" htmlFor="reg-closing">Closing Cash — counted (₹)</label>
            <input
              className="inp" id="reg-closing" name="closing" type="number" step="any" min={0}
              value={closing} onChange={(e) => setClosing(e.target.value)} placeholder="Count the drawer…"
            />
          </div>
        </div>

        <div style={{ marginBottom: 18 }}>
          <label className="fld" htmlFor="reg-notes">Notes</label>
          <input className="inp" id="reg-notes" name="notes" defaultValue={notes} placeholder="Any remarks for the day…" />
        </div>

        <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn btn-primary" type="submit" disabled={missingTable || busy} aria-busy={busy}>
            {busy ? "Saving…" : "Save Register Entry"}
          </button>
          <div style={{ fontSize: 13, color: "var(--mut)" }}>
            Expected closing: <b style={{ color: "var(--txt)" }}>{money(expected)}</b>
            {closing !== "" && Math.abs(diff) >= 0.5 && (
              <span style={{ color: "var(--red)", marginLeft: 8, fontWeight: 700 }}>
                Difference {diff > 0 ? "+" : "−"}{money(Math.abs(diff))}
              </span>
            )}
          </div>
        </div>
      </form>
      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}

function SummaryCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={{ fontSize: 11.5, color: "var(--mut)", textTransform: "uppercase", fontWeight: 700, letterSpacing: ".5px" }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 800, marginTop: 6, letterSpacing: -0.3, color }}>{value}</div>
    </div>
  );
}
