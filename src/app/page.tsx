import Link from "next/link";
import { redirect } from "next/navigation";
import { getShop } from "@/lib/shop";

export const dynamic = "force-dynamic";

const FEATURES = [
  {
    title: "Fast GST billing",
    body: "Keyboard-first POS with CGST/SGST and IGST handled automatically, partial payments, bill discounts and UPI QR on every invoice.",
  },
  {
    title: "Stock that stays honest",
    body: "Stock decrements on sale, restores on returns, and warns before you bill more than you have. Low-stock alerts on the dashboard.",
  },
  {
    title: "Dues & payments",
    body: "See exactly who owes what — credit notes included — record part-payments, and share invoices on WhatsApp with a pay link.",
  },
  {
    title: "Reports ready for filing",
    body: "Sales, GST, collections and expenses by date range, with Excel export and a printable summary for your CA.",
  },
  {
    title: "Cash register & expenses",
    body: "Daily drawer closing that counts cash sales, due collections, expenses and purchases — so the difference is never a mystery.",
  },
  {
    title: "Works on your phone",
    body: "Installable PWA designed for the counter: bill from a phone, tablet or computer, with your data synced in the cloud.",
  },
];

export default async function Home() {
  // Signed-in shop owners go straight to their dashboard.
  const shop = await getShop().catch(() => null);
  if (shop) redirect("/dashboard");

  return (
    <div style={{ minHeight: "100dvh", background: "var(--bg)" }}>
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          padding: "16px 24px",
          maxWidth: 1080,
          margin: "0 auto",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="Hisab logo" width={40} height={40} style={{ borderRadius: 11 }} />
          <div>
            <b style={{ fontSize: 18, display: "block", lineHeight: 1.1 }}>Hisab</b>
            <span style={{ fontSize: 11.5, color: "var(--mut)" }}>POS &amp; GST Invoicing</span>
          </div>
        </div>
        <nav style={{ display: "flex", gap: 10, flexWrap: "wrap" }} aria-label="Account">
          <Link href="/login" className="btn" style={{ textDecoration: "none" }}>
            Sign in
          </Link>
          <Link href="/signup" className="btn btn-primary" style={{ textDecoration: "none" }}>
            Create your shop
          </Link>
        </nav>
      </header>

      <main style={{ maxWidth: 1080, margin: "0 auto", padding: "32px 24px 64px" }}>
        <section style={{ textAlign: "center", padding: "40px 0 48px" }}>
          <h1
            style={{
              fontSize: "clamp(30px, 6vw, 52px)",
              fontWeight: 800,
              letterSpacing: -0.8,
              lineHeight: 1.12,
              maxWidth: 760,
              margin: "0 auto 18px",
            }}
          >
            Billing, stock and GST for your shop — without the headache.
          </h1>
          <p
            style={{
              fontSize: 17,
              color: "var(--mut)",
              lineHeight: 1.6,
              maxWidth: 620,
              margin: "0 auto 30px",
            }}
          >
            Hisab is a simple, phone-friendly POS made for Indian shops. Make GST invoices in
            seconds, track dues and stock, and close the cash drawer with confidence.
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <Link
              href="/signup"
              className="btn btn-primary"
              style={{ textDecoration: "none", padding: "14px 28px", fontSize: 15 }}
            >
              Create your shop — it&apos;s free to start
            </Link>
            <Link
              href="/login"
              className="btn"
              style={{ textDecoration: "none", padding: "14px 28px", fontSize: 15 }}
            >
              Sign in
            </Link>
          </div>
        </section>

        <section
          aria-label="Why shops trust Hisab"
          style={{
            display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center",
            marginBottom: 36, fontSize: 13, fontWeight: 700, color: "var(--mut)",
          }}
        >
          {["GST-ready invoices", "Your shop's data stays private to your shop", "Works on phone, tablet and computer", "No installation needed"].map((t) => (
            <span key={t} className="card" style={{ padding: "8px 14px", borderRadius: 999 }}>{t}</span>
          ))}
        </section>

        <section
          aria-label="Features"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill,minmax(290px,1fr))",
            gap: 18,
          }}
        >
          {FEATURES.map((f) => (
            <article key={f.title} className="card" style={{ padding: 24 }}>
              <h2 style={{ fontSize: 16.5, fontWeight: 800, marginBottom: 8 }}>{f.title}</h2>
              <p style={{ fontSize: 14, color: "var(--mut)", lineHeight: 1.6 }}>{f.body}</p>
            </article>
          ))}
        </section>

        <section className="card" style={{ padding: 28, marginTop: 36, textAlign: "center" }}>
          <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>Ready when you are</h2>
          <p style={{ fontSize: 14.5, color: "var(--mut)", lineHeight: 1.6, marginBottom: 20 }}>
            Create your shop, add a few products, and make your first invoice in minutes.
            You can load sample data first to explore — it only loads into an empty shop.
          </p>
          <Link href="/signup" className="btn btn-primary" style={{ textDecoration: "none" }}>
            Get started
          </Link>
        </section>
      </main>

      <footer
        style={{
          borderTop: "1px solid var(--line)",
          padding: "22px 24px",
          textAlign: "center",
          fontSize: 13,
          color: "var(--mut)",
        }}
      >
        <p style={{ marginBottom: 8 }}>
          <Link href="/terms" style={{ color: "var(--mut)", fontWeight: 600 }}>
            Terms of Service
          </Link>
          {" · "}
          <Link href="/privacy" style={{ color: "var(--mut)", fontWeight: 600 }}>
            Privacy Policy
          </Link>
          {" · "}
          {/* TODO: replace with the real support address before launch */}
          <a href="mailto:support@hisab.example" style={{ color: "var(--mut)", fontWeight: 600 }}>
            Support (support@hisab.example — placeholder)
          </a>
        </p>
        <p>Hisab · POS &amp; GST Invoicing for shops</p>
      </footer>
    </div>
  );
}
