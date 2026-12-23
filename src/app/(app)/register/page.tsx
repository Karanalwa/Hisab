import { validPurchaseAmount } from "@/lib/accounting";
import { createClient } from "@/lib/supabase/server";
import { money, fmtDate, todayISO } from "@/lib/gst";
import { fetchAll, fetchCreditNotes, isMissingTableError } from "@/lib/fetchAll";
import DbError from "@/components/DbError";
import RegisterClient, { type RegisterSummary } from "./RegisterClient";
import type { Payment } from "@/lib/types";

export const dynamic = "force-dynamic";

type InvoiceLite = {
  id: string;
  no: string;
  date: string;
  customer_name: string;
  total: number;
  paid: number;
  payments: Payment[];
  pay_mode: string;
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const sp = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date || "") ? sp.date! : todayISO();
  const supabase = await createClient();

  const [allInvoicesRes, regRes, creditRes, expensesRes, purchasesRes] = await Promise.all([
    // All invoices: cash received on `date` may settle older bills.
    fetchAll<InvoiceLite>((f, t) =>
      supabase
        .from("invoices")
        .select("id,no,date,customer_name,total,paid,payments,pay_mode")
        .order("date", { ascending: false })
        .range(f, t)
    ),
    supabase.from("cash_register").select("opening,expenses,closing,notes").eq("date", date).limit(1),
    fetchCreditNotes(supabase, { from: date, to: date }),
    fetchAll<{ amount: number }>((f, t) =>
      supabase.from("expenses").select("amount").eq("date", date).order("date").range(f, t)
    ),
    fetchAll<{ qty: number; cost: number }>((f, t) =>
      supabase.from("purchases").select("qty,cost").eq("date", date).order("date").range(f, t)
    ),
  ]);

  const missingTable = isMissingTableError(regRes.error);
  const reg = (regRes.data && regRes.data[0]) || null;
  const invoices = allInvoicesRes.rows;
  const todaysInvoices = invoices.filter((i) => i.date === date);

  // Collections received on `date`, split by mode and by whether the bill
  // itself was made today (cash sales) or earlier (due collections).
  let cashSales = 0, dueCollections = 0, upiCollected = 0, cardCollected = 0, otherCollected = 0;
  for (const inv of invoices) {
    const pays = inv.payments || [];
    const entries: Payment[] = pays.length
      ? pays
      : (inv.paid || 0) > 0
        ? [{ date: inv.date, amount: inv.paid, mode: inv.pay_mode }]
        : [];
    for (const p of entries) {
      if (p.date !== date || !(p.amount > 0)) continue;
      if (p.mode === "Cash") {
        if (inv.date === date) cashSales += p.amount;
        else dueCollections += p.amount;
      } else if (p.mode === "UPI") upiCollected += p.amount;
      else if (p.mode === "Card") cardCollected += p.amount;
      else otherCollected += p.amount;
    }
  }

  const creditSales = todaysInvoices
    .filter((i) => i.pay_mode === "Credit")
    .reduce((s, i) => s + (i.total || 0), 0);
  const totalBilled = todaysInvoices.reduce((s, i) => s + (i.total || 0), 0);
  const returns = creditRes.rows.reduce((s, cn) => s + (cn.total || 0), 0);
  const expensesMissing = isMissingTableError(expensesRes.error);
  const purchasesMissing = isMissingTableError(purchasesRes.error);

  const validPurchases = purchasesRes.rows.filter(p => validPurchaseAmount(p.qty, p.cost));
  const summary: RegisterSummary = {
    date,
    cashSales,
    dueCollections,
    upiCollected,
    cardCollected,
    otherCollected,
    creditSales,
    totalBilled,
    returns,
    expensesTable: expensesRes.rows.reduce((s, e) => s + (e.amount || 0), 0),
    expensesTableCount: expensesRes.rows.length,
    purchases: validPurchases.reduce((s, p) => s + (p.qty || 0) * (p.cost || 0), 0),
    purchasesCount: validPurchases.length,
  };

  return (
    <div className="animate-fade-in">
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4, letterSpacing: -0.3 }}>Cash Register</h2>
        <p style={{ color: "var(--mut)", fontSize: 13.5 }}>Daily cash drawer closing — {fmtDate(date)}</p>
      </div>

      <DbError error={allInvoicesRes.error} what="Invoices" />
      <DbError error={creditRes.error} what="Credit notes" />
      {!expensesMissing && <DbError error={expensesRes.error} what="Expenses" />}
      {validPurchases.length < purchasesRes.rows.length && <p role="alert">Purchase records with invalid quantities or costs were excluded from expected cash. Review Purchase History before closing the drawer.</p>}
      {!purchasesMissing && <DbError error={purchasesRes.error} what="Purchases" />}

      {missingTable && (
        <div role="alert" className="card" style={{ padding: 18, marginBottom: 20, background: "var(--red-soft)", borderColor: "var(--red)" }}>
          <div style={{ fontWeight: 700, color: "var(--red)", marginBottom: 4 }}>Database migration required</div>
          <p style={{ fontSize: 13, color: "var(--txt)" }}>
            The <code>cash_register</code> table does not exist yet, so entries cannot be saved.
            Ask your admin to run the pending Supabase migration, then refresh. The figures
            below are still calculated from your invoices.
          </p>
        </div>
      )}

      <RegisterClient
        summary={summary}
        opening={reg?.opening ?? 0}
        manualExpenses={reg?.expenses ?? 0}
        closing={reg?.closing ?? 0}
        notes={reg?.notes || ""}
        missingTable={missingTable}
      />

      <div className="card" style={{ padding: "18px 22px" }}>
        <h3 style={{ fontWeight: 800, marginBottom: 14, fontSize: 15 }}>Invoices — {fmtDate(date)}</h3>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Invoice</th><th>Customer</th><th className="r">Total</th><th className="r">Paid</th><th>Mode</th></tr></thead>
            <tbody>
              {todaysInvoices.map((i) => (
                <tr key={i.id}>
                  <td style={{ fontWeight: 700 }}>{i.no}</td>
                  <td style={{ color: "var(--mut)" }}>{i.customer_name}</td>
                  <td className="r" style={{ fontWeight: 700 }}>{money(i.total)}</td>
                  <td className="r" style={{ color: "var(--mut)" }}>{money(i.paid)}</td>
                  <td><span className="pill pill-info">{i.pay_mode}</span></td>
                </tr>
              ))}
              {!todaysInvoices.length && <tr><td colSpan={5} style={{ color: "var(--mut)", padding: "16px 12px" }}>No invoices for this date.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
