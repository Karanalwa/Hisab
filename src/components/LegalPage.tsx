import Link from "next/link";

export default function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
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
          maxWidth: 820,
          margin: "0 auto",
        }}
      >
        <Link
          href="/"
          style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "var(--txt)" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="Hisab logo" width={34} height={34} style={{ borderRadius: 9 }} />
          <b style={{ fontSize: 16 }}>Hisab</b>
        </Link>
        <Link href="/login" className="btn btn-sm" style={{ textDecoration: "none" }}>
          Sign in
        </Link>
      </header>
      <main className="card ledger-legal" style={{ maxWidth: 820, margin: "12px auto 48px", padding: "32px 28px" }}>
        <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: -0.4, marginBottom: 6 }}>{title}</h1>
        <p style={{ fontSize: 13, color: "var(--mut)", marginBottom: 24 }}>Last updated: {updated}</p>
        <div style={{ fontSize: 14.5, lineHeight: 1.7, color: "var(--txt)" }}>{children}</div>
        <p style={{ fontSize: 13, color: "var(--mut)", marginTop: 32 }}>
          <Link href="/terms" style={{ color: "var(--brand)", fontWeight: 600 }}>
            Terms of Service
          </Link>
          {" · "}
          <Link href="/privacy" style={{ color: "var(--brand)", fontWeight: 600 }}>
            Privacy Policy
          </Link>
          {" · "}
          <Link href="/" style={{ color: "var(--brand)", fontWeight: 600 }}>
            Home
          </Link>
        </p>
      </main>
    </div>
  );
}

export function LegalSection({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 22 }}>
      <h2 style={{ fontSize: 16.5, fontWeight: 800, marginBottom: 8 }}>{heading}</h2>
      {children}
    </section>
  );
}
