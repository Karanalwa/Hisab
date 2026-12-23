import { createClient } from "@/lib/supabase/server";
import { money } from "@/lib/gst";
import { fetchAll } from "@/lib/fetchAll";
import DbError from "@/components/DbError";
import ExpensesClient from "./ExpensesClient";
import { EXPENSE_CATEGORIES } from "@/lib/validate";
import type { Expense } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; category?: string }>;
}) {
  const sp = await searchParams;
  const from = sp.from || "";
  const to = sp.to || "";
  const category = sp.category || "";

  const supabase = await createClient();
  const { rows: list, error } = await fetchAll<Omit<Expense, "shop_id">>((f, t) => {
    let q = supabase
      .from("expenses")
      .select("id,date,category,amount,description")
      .order("date", { ascending: false });
    if (from) q = q.gte("date", from);
    if (to) q = q.lte("date", to);
    if (category) q = q.eq("category", category);
    return q.range(f, t);
  });
  const total = list.reduce((s, e) => s + (e.amount || 0), 0);

  return (
    <div className="animate-fade-in">
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4, letterSpacing: -0.3 }}>Expenses</h2>
        <p style={{ color: "var(--mut)", fontSize: 13.5 }}>Track business spending by category</p>
      </div>

      <DbError error={error} what="Expenses" />

      <form method="get" className="card filter-bar" style={{ padding: "16px 22px", marginBottom: 20 }} aria-label="Filter expenses">
        <div>
          <label className="fld" htmlFor="exp-from">From</label>
          <input className="inp" id="exp-from" type="date" name="from" defaultValue={from} />
        </div>
        <div>
          <label className="fld" htmlFor="exp-to">To</label>
          <input className="inp" id="exp-to" type="date" name="to" defaultValue={to} />
        </div>
        <div>
          <label className="fld" htmlFor="exp-category">Category</label>
          <select className="inp" id="exp-category" name="category" defaultValue={category}>
            <option value="">All categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <button className="btn btn-primary" type="submit">Apply filters</button>
        {(from || to || category) && (
          <a href="/expenses" className="btn" style={{ textDecoration: "none" }}>Clear</a>
        )}
      </form>

      <div className="card" style={{ padding: 18, marginBottom: 20, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ fontSize: 20, fontWeight: 800, color: "var(--red)" }}>{money(total)}</div>
        <div style={{ fontSize: 12, color: "var(--mut)", fontWeight: 600 }}>
          TOTAL {from || to || category ? "IN FILTERED RANGE" : "ALL TIME"} · {list.length}{" "}
          {list.length === 1 ? "expense" : "expenses"}
        </div>
      </div>

      <ExpensesClient expenses={list} />
    </div>
  );
}
