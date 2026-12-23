import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import { invoiceDue, money, fmtDate, todayISO, addDaysISO, DUE_EPS } from "@/lib/gst";
import { fetchAll, fetchCreditNotes, creditTotalsByInvoice } from "@/lib/fetchAll";
import DbError from "@/components/DbError";
import type { InvoiceItem, Payment } from "@/lib/types";
import Link from "next/link";
import DashboardCharts from "./DashboardCharts";
import Icon, { type IconName } from "@/components/icons";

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
  items: InvoiceItem[];
};
type ProductLite = { id: string; name: string; stock: number; low: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function shortDate(iso: string) {
  const [, m, d] = iso.split("-");
  return `${parseInt(d, 10)} ${MONTHS[parseInt(m, 10) - 1]}`;
}

export default async function Dashboard() {
  const shop = await getShop();
  const supabase = await createClient();
  const today = todayISO();

  const [invoicesRes, productsRes, creditRes, customersRes] = await Promise.all([
    fetchAll<InvoiceLite>((f, t) =>
      supabase
        .from("invoices")
        .select("id,no,date,customer_name,total,paid,payments,pay_mode,items")
        .order("date", { ascending: false })
        .range(f, t)
    ),
    fetchAll<ProductLite>((f, t) =>
      supabase.from("products").select("id,name,stock,low").order("name").range(f, t)
    ),
    fetchCreditNotes(supabase),
    supabase.from("customers").select("id", { count: "exact", head: true }),
  ]);
  const customerCount = customersRes.count ?? 0;
  const invoices = invoicesRes.rows;
  const products = productsRes.rows;
  const creditByInvoice = creditTotalsByInvoice(creditRes.rows);
  const creditTotalAll = creditRes.rows.reduce((s, cn) => s + (cn.total || 0), 0);

  const todays = invoices.filter((i) => i.date === today);
  const todayCredit = creditRes.rows
    .filter((cn) => cn.date === today)
    .reduce((s, cn) => s + (cn.total || 0), 0);
  const todaySales = todays.reduce((s, i) => s + (i.total || 0), 0) - todayCredit;
  const totalSales = invoices.reduce((s, i) => s + (i.total || 0), 0) - creditTotalAll;
  const outstanding = invoices.reduce((s, i) => {
    const due = invoiceDue(i, creditByInvoice.get(i.id) || 0);
    return s + (due > DUE_EPS ? due : 0);
  }, 0);
  const lowStock = products.filter((p) => p.stock <= p.low);

  const stats: { label: string; value: string; color: string; icon: IconName; soft: string }[] = [
    { label: "Today's Sales", value: money(todaySales), color: "#10b981", icon: "cash", soft: "#d1fae5" },
    { label: "Today's Invoices", value: String(todays.length), color: "#0ea5e9", icon: "receipt", soft: "#e0f2fe" },
    { label: "All-time Sales (net of returns)", value: money(totalSales), color: "#6366f1", icon: "chart", soft: "#e0e7ff" },
    { label: "Outstanding Dues", value: money(outstanding), color: "#ef4444", icon: "clock", soft: "#fee2e2" },
    { label: "Low-stock Items", value: String(lowStock.length), color: "#f59e0b", icon: "box", soft: "#fef3c7" },
  ];

  // ---- chart data ----
  const dates30 = Array.from({ length: 30 }, (_, i) => addDaysISO(today, i - 29));
  const byDate: Record<string, number> = {};
  invoices.forEach((i) => { byDate[i.date] = (byDate[i.date] || 0) + (i.total || 0); });
  creditRes.rows.forEach((cn) => { byDate[cn.date] = (byDate[cn.date] || 0) - (cn.total || 0); });
  const trend = dates30.map((d) => ({ date: shortDate(d), total: Math.round((byDate[d] || 0) * 100) / 100 }));

  const prodRevenue: Record<string, number> = {};
  invoices.forEach((inv) => {
    (inv.items || []).forEach((it: InvoiceItem) => {
      const rev = (it.qty || 0) * (it.price || 0) * (1 - (it.disc || 0) / 100);
      prodRevenue[it.name] = (prodRevenue[it.name] || 0) + rev;
    });
  });
  const topProducts = Object.entries(prodRevenue)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, revenue]) => ({ name: name.length > 18 ? name.slice(0, 18) + "…" : name, revenue }));

  // Payment modes from actual payments received, not the invoice's nominal mode.
  const byMode: Record<string, number> = {};
  invoices.forEach((i) => {
    const pays = i.payments || [];
    if (pays.length) {
      pays.forEach((p) => { byMode[p.mode] = (byMode[p.mode] || 0) + (p.amount || 0); });
    } else if ((i.paid || 0) > 0) {
      byMode[i.pay_mode] = (byMode[i.pay_mode] || 0) + (i.paid || 0);
    }
  });
  const payModes = Object.entries(byMode)
    .filter(([, v]) => v > 0)
    .map(([name, value]) => ({ name, value }));

  const isNewShop = products.length === 0 && invoices.length === 0;

  return (
    <div className="animate-fade-in">
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4, letterSpacing: -0.3 }}>Dashboard</h2>
        <p style={{ color: "var(--mut)", fontSize: 13.5 }}>Welcome back to {shop?.name}</p>
      </div>

      <DbError error={invoicesRes.error} what="Invoices" />
      <DbError error={productsRes.error} what="Products" />
      <DbError error={creditRes.error} what="Credit notes" />

      {(isNewShop || !shop?.gstin || !shop?.upi_id) && !invoicesRes.error && !productsRes.error && (
        <div className="card" style={{ padding: "22px 24px", marginBottom: 24 }}>
          <h3 style={{ fontSize: 16, fontWeight: 800, marginBottom: 6 }}>Set up your shop</h3>
          <p style={{ fontSize: 13.5, color: "var(--mut)", marginBottom: 16 }}>
            Finish these steps and billing becomes one-tap easy.
          </p>
          <div style={{ display: "grid", gap: 10 }}>
            {[
              {
                done: Boolean(shop?.gstin && shop?.upi_id),
                label: "Add GSTIN and UPI ID",
                hint: "So invoices are GST-ready and customers can pay by QR.",
                href: "/settings",
                cta: "Open Settings",
              },
              {
                done: products.length > 0,
                label: "Add your first product",
                hint: "Name, price, GST rate and stock — takes a minute.",
                href: "/products",
                cta: "Add product",
              },
              {
                done: customerCount > 0,
                label: "Add a customer (optional)",
                hint: "Regulars get dues tracking and WhatsApp invoices. Walk-ins work without this.",
                href: "/customers",
                cta: "Add customer",
              },
              {
                done: invoices.length > 0,
                label: "Create your first bill",
                hint: "Search a product, tap to add, choose payment, save.",
                href: "/billing",
                cta: "Start billing",
              },
            ].map((step) => (
              <div
                key={step.label}
                style={{
                  display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap",
                  padding: "12px 14px", border: "1px solid var(--line)", borderRadius: 12,
                  opacity: step.done ? 0.65 : 1,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 30, height: 30, borderRadius: 999, flexShrink: 0,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    background: step.done ? "var(--green-soft)" : "var(--brand-soft)",
                    color: step.done ? "var(--green)" : "var(--brand)",
                    fontWeight: 800, fontSize: 13,
                  }}
                >
                  {step.done ? <Icon name="check" size={16} /> : "•"}
                </span>
                <span style={{ flex: "1 1 220px", minWidth: 0 }}>
                  <b style={{ fontSize: 14, textDecoration: step.done ? "line-through" : "none" }}>
                    {step.label}
                  </b>
                  <span style={{ display: "block", fontSize: 12.5, color: "var(--mut)", marginTop: 2 }}>
                    {step.done ? "Done" : step.hint}
                  </span>
                </span>
                {!step.done && (
                  <Link href={step.href} className="btn btn-sm btn-primary" style={{ textDecoration: "none" }}>
                    {step.cta}
                  </Link>
                )}
              </div>
            ))}
          </div>
          {isNewShop && (
            <p style={{ fontSize: 12.5, color: "var(--mut)", marginTop: 14 }}>
              Just exploring? Load sample data from{" "}
              <Link href="/settings" style={{ color: "var(--brand)", fontWeight: 700 }}>Settings</Link>{" "}
              — it only loads into an empty shop, so do it before adding real products.
            </p>
          )}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(210px,1fr))", gap: 16, marginBottom: 24 }}>
        {stats.map((s) => (
          <div key={s.label} className="card card-hover" style={{ padding: 20, display: "flex", alignItems: "center", gap: 16 }}>
            <div aria-hidden="true" style={{
              width: 52, height: 52, borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center",
              color: s.color, background: s.soft, flexShrink: 0
            }}><Icon name={s.icon} size={24} /></div>
            <div style={{ minWidth: 0, overflow: "hidden" }}>
              <div style={{ fontSize: 11.5, color: "var(--mut)", textTransform: "uppercase", letterSpacing: ".6px", fontWeight: 700 }}>{s.label}</div>
              <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4, letterSpacing: -0.3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.value}</div>
            </div>
          </div>
        ))}
      </div>

      <DashboardCharts trend={trend} topProducts={topProducts} payModes={payModes} />

      <div className="grid-2" style={{ marginTop: 24 }}>
        <div className="card" style={{ padding: "22px 24px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--txt)" }}>Recent Invoices</h3>
            <Link href="/invoices" style={{ fontSize: 12.5, fontWeight: 700, color: "var(--brand)", textDecoration: "none" }}>View all →</Link>
          </div>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th className="r">Total</th></tr></thead>
              <tbody>
                {invoices.slice(0, 8).map((i) => (
                  <tr key={i.id}>
                    <td style={{ fontWeight: 700, color: "var(--txt)" }}>{i.no}</td>
                    <td style={{ color: "var(--mut)" }}>{i.customer_name}</td>
                    <td style={{ color: "var(--mut)" }}>{fmtDate(i.date)}</td>
                    <td className="r" style={{ fontWeight: 700 }}>{money(i.total)}</td>
                  </tr>
                ))}
                {!invoices.length && (
                  <tr><td colSpan={4} style={{ color: "var(--mut)", padding: "20px 12px" }}>
                    No invoices yet. <Link href="/billing" style={{ color: "var(--brand)", fontWeight: 700 }}>Create one from Billing →</Link>
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card" style={{ padding: "22px 24px" }}>
          <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--txt)", marginBottom: 16 }}>Low Stock Alerts</h3>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Product</th><th className="r">Stock</th><th className="r">Low at</th></tr></thead>
              <tbody>
                {lowStock.slice(0, 10).map((p) => (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 600, color: "var(--txt)" }}>{p.name}</td>
                    <td className="r" style={{ color: "var(--red)", fontWeight: 700 }}>{p.stock}</td>
                    <td className="r" style={{ color: "var(--mut)" }}>{p.low}</td>
                  </tr>
                ))}
                {!lowStock.length && (
                  <tr><td colSpan={3} style={{ color: "var(--mut)", padding: "20px 12px" }}>
                    {products.length ? "All stock levels healthy" : <>No products yet. <Link href="/products" style={{ color: "var(--brand)", fontWeight: 700 }}>Add products →</Link></>}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
