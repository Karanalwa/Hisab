"use client";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, PieChart, Pie, Cell, Legend,
} from "recharts";
import Link from "next/link";
import { money } from "@/lib/gst";

const COLORS = ["#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#6366f1", "#8b5cf6", "#ec4899"];

/** Compact ₹ axis labels: ₹950, ₹1.2k, ₹3.4L, ₹1.1Cr — never a row of "₹0k". */
export function compactINR(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)}Cr`;
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)}L`;
  if (abs >= 1000) return `${sign}₹${trim(abs / 1000)}k`;
  return `${sign}₹${Math.round(abs)}`;
}
function trim(n: number): string {
  return n >= 100 ? String(Math.round(n)) : String(Math.round(n * 10) / 10);
}

function EmptyChart({ text, href, cta }: { text: string; href: string; cta: string }) {
  return (
    <div
      style={{
        height: 280,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
        textAlign: "center",
        padding: 20,
      }}
    >
      <p style={{ color: "var(--mut)", fontSize: 13.5, lineHeight: 1.6 }}>{text}</p>
      <Link href={href} className="btn btn-primary btn-sm" style={{ textDecoration: "none" }}>
        {cta}
      </Link>
    </div>
  );
}

export default function DashboardCharts({
  trend,
  topProducts,
  payModes,
}: {
  trend: { date: string; total: number }[];
  topProducts: { name: string; revenue: number }[];
  payModes: { name: string; value: number }[];
}) {
  const trendTotal = trend.reduce((s, d) => s + d.total, 0);
  const bestDay = trend.reduce((best, d) => (d.total > best.total ? d : best), trend[0] || { date: "", total: 0 });
  const hasTrend = trend.some((d) => d.total !== 0);

  return (
    <div className="grid-2" style={{ marginTop: 24 }}>
      <div className="card" style={{ padding: "22px 24px" }}>
        <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--txt)", marginBottom: 16 }}>Sales Trend (30 Days)</h3>
        <p className="sr-only">
          {hasTrend
            ? `Sales over the last 30 days totalled ${money(trendTotal)}. Best day was ${bestDay.date} with ${money(bestDay.total)}.`
            : "No sales in the last 30 days."}
        </p>
        {hasTrend ? (
          <div style={{ width: "100%", height: 280 }} aria-hidden="true">
            <ResponsiveContainer>
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--mut)" }} axisLine={{ stroke: "var(--line)" }} interval="preserveStartEnd" minTickGap={28} />
                <YAxis tick={{ fontSize: 11, fill: "var(--mut)" }} axisLine={{ stroke: "var(--line)" }} tickFormatter={(v: number) => compactINR(v)} width={56} />
                <Tooltip
                  contentStyle={{ background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 10, fontSize: 12 }}
                  formatter={(value: unknown) => [money(Number(value || 0)), "Sales"]}
                />
                <Line type="monotone" dataKey="total" stroke="#0ea5e9" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyChart text="No sales in the last 30 days yet. Your daily sales will appear here." href="/billing" cta="Make an invoice" />
        )}
      </div>

      <div className="card" style={{ padding: "22px 24px" }}>
        <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--txt)", marginBottom: 16 }}>Top Products</h3>
        <p className="sr-only">
          {topProducts.length
            ? "Top products by revenue: " + topProducts.map((p) => `${p.name} ${money(p.revenue)}`).join(", ") + "."
            : "No product sales yet."}
        </p>
        {topProducts.length ? (
          <div style={{ width: "100%", height: 280 }} aria-hidden="true">
            <ResponsiveContainer>
              <BarChart data={topProducts} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis type="number" tick={{ fontSize: 11, fill: "var(--mut)" }} axisLine={{ stroke: "var(--line)" }} tickFormatter={(v: number) => compactINR(v)} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: "var(--mut)" }} axisLine={{ stroke: "var(--line)" }} width={100} />
                <Tooltip
                  contentStyle={{ background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 10, fontSize: 12 }}
                  formatter={(value: unknown) => [money(Number(value || 0)), "Revenue"]}
                />
                <Bar dataKey="revenue" fill="#0ea5e9" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyChart text="No product sales yet. Once you bill, your best sellers will show here." href="/products" cta="Add products" />
        )}
      </div>

      <div className="card" style={{ padding: "22px 24px" }}>
        <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--txt)", marginBottom: 16 }}>Payment Modes (collected)</h3>
        <p className="sr-only">
          {payModes.length
            ? "Collections by payment mode: " + payModes.map((p) => `${p.name} ${money(p.value)}`).join(", ") + "."
            : "No payments collected yet."}
        </p>
        {payModes.length ? (
          <div style={{ width: "100%", height: 260 }} aria-hidden="true">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={payModes} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} innerRadius={50} paddingAngle={3}>
                  {payModes.map((_, idx) => (
                    <Cell key={`cell-${idx}`} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Legend verticalAlign="bottom" height={36} iconType="circle" wrapperStyle={{ fontSize: 12, color: "var(--mut)" }} />
                <Tooltip
                  contentStyle={{ background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 10, fontSize: 12 }}
                  formatter={(value: unknown, name: unknown) => [money(Number(value || 0)), String(name || "")]}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyChart text="No payments collected yet. Cash, UPI and card collections will appear here." href="/billing" cta="Make an invoice" />
        )}
      </div>
    </div>
  );
}
