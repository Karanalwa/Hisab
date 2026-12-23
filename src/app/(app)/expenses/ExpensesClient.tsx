"use client";
import { useState, useRef } from "react";
import { saveExpense, deleteExpense } from "@/actions/expenses";
import { money, fmtDate, todayISO } from "@/lib/gst";
import { useHotkey, kbdHint } from "@/lib/hotkey";
import { Modal, Toast, useToast, FormError, DeleteButton } from "@/components/ui";
import { EXPENSE_CATEGORIES } from "@/lib/validate";
import type { Expense } from "@/lib/types";

type ExpenseRow = Omit<Expense, "shop_id">;

export default function ExpensesClient({ expenses }: { expenses: ExpenseRow[] }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ id: "", date: todayISO(), category: "Other", amount: "", description: "" });
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // synchronous double-submit guard (state updates are async)
  const [err, setErr] = useState("");
  const [toast, showToast] = useToast();

  function add() {
    setForm({ id: "", date: todayISO(), category: "Other", amount: "", description: "" });
    setErr("");
    setOpen(true);
  }
  function edit(e: ExpenseRow) {
    setForm({ id: e.id, date: e.date, category: e.category, amount: String(e.amount), description: e.description || "" });
    setErr("");
    setOpen(true);
  }
  useHotkey("a", add, !open);

  const filtered = expenses.filter((e) =>
    (e.description || "").toLowerCase().includes(q.toLowerCase()) ||
    (e.category || "").toLowerCase().includes(q.toLowerCase())
  );

  const byCat: Record<string, number> = {};
  expenses.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + (e.amount || 0); });

  async function submit(fd: FormData) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr("");
    try {
      const res = await saveExpense(fd);
      if (res?.error) { setErr(res.error); return; }
      setOpen(false);
      showToast(form.id ? "Expense updated." : "Expense added.");
    } catch (e) {
      setErr((e as Error).message || "Could not save the expense.");
    } finally {
      busyRef.current = false; setBusy(false);
    }
  }

  // Keep a legacy/custom category selectable when editing.
  const catOptions = EXPENSE_CATEGORIES.includes(form.category)
    ? EXPENSE_CATEGORIES
    : [...EXPENSE_CATEGORIES, form.category];

  return (
    <div>
      <div className="card" style={{ padding: "18px 22px", marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
          <div style={{ flex: "1 1 220px", maxWidth: 340 }}>
            <label className="fld" htmlFor="expense-search">Search</label>
            <input id="expense-search" className="inp" placeholder="Search expenses…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button className="btn btn-primary" onClick={add}>+ Add Expense <kbd style={kbdHint}>A</kbd></button>
        </div>

        {Object.keys(byCat).length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(160px,1fr))", gap: 12, marginBottom: 18 }}>
            {Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([cat, amt]) => (
              <div key={cat} className="card" style={{ padding: 14 }}>
                <div style={{ fontSize: 11.5, color: "var(--mut)", textTransform: "uppercase", fontWeight: 700, letterSpacing: ".5px" }}>{cat}</div>
                <div style={{ fontSize: 18, fontWeight: 800, marginTop: 6, color: "var(--red)" }}>{money(amt)}</div>
              </div>
            ))}
          </div>
        )}

        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Date</th><th>Category</th><th>Description</th><th className="r">Amount</th><th></th></tr></thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id}>
                  <td style={{ color: "var(--mut)" }}>{fmtDate(e.date)}</td>
                  <td><span className="pill pill-info">{e.category}</span></td>
                  <td style={{ fontWeight: 600, color: "var(--txt)" }}>{e.description || "—"}</td>
                  <td className="r" style={{ fontWeight: 700, color: "var(--red)" }}>{money(e.amount)}</td>
                  <td className="r" style={{ whiteSpace: "nowrap" }}>
                    <button className="btn btn-sm" onClick={() => edit(e)}>Edit</button>{" "}
                    <DeleteButton
                      action={deleteExpense}
                      id={e.id}
                      confirmText={`Delete this ${e.category} expense of ${money(e.amount)}? This cannot be undone.`}
                      onDone={() => showToast("Expense deleted.")}
                      onError={(m) => showToast(m, "err")}
                    />
                  </td>
                </tr>
              ))}
              {!filtered.length && (
                <tr><td colSpan={5} style={{ color: "var(--mut)", padding: "20px 12px" }}>
                  {q ? "No expenses match your search." : "No expenses in this range. Add one to start tracking spending."}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <Modal title={`${form.id ? "Edit" : "Add"} Expense`} onClose={() => !busy && setOpen(false)}>
          <form action={submit}>
            <input type="hidden" name="id" value={form.id} />
            <FormError msg={err} />
            <div className="row-2" style={{ marginBottom: 14 }}>
              <div>
                <label className="fld" htmlFor="exp-date">Date</label>
                <input className="inp" id="exp-date" name="date" type="date" defaultValue={form.date} required />
              </div>
              <div>
                <label className="fld" htmlFor="exp-cat">Category</label>
                <select className="inp" id="exp-cat" name="category" defaultValue={form.category}>
                  {catOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <div className="row-2" style={{ marginBottom: 14 }}>
              <div>
                <label className="fld" htmlFor="exp-amount">Amount (₹)</label>
                <input
                  className="inp" id="exp-amount" name="amount" type="number" step="any" min={0.01}
                  defaultValue={form.amount} required placeholder="0.00" autoFocus
                />
              </div>
              <div>
                <label className="fld" htmlFor="exp-desc">Description <span className="optional">(optional)</span></label>
                <input className="inp" id="exp-desc" name="description" defaultValue={form.description} placeholder="Optional…" />
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 16, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button type="button" className="btn" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
                {busy ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      <Toast msg={toast.msg} kind={toast.kind} />
    </div>
  );
}
