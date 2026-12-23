import Link from "next/link";

export default function NotFound() {
  return (
    <div
      style={{
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        background: "linear-gradient(160deg, #0f172a, #1e293b 60%, #334155)",
      }}
    >
      <div className="card" style={{ width: "100%", maxWidth: 420, padding: 36, textAlign: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo.svg"
          alt="Hisab logo"
          width={56}
          height={56}
          style={{ borderRadius: 15, display: "inline-block", marginBottom: 16 }}
        />
        <h1 style={{ fontSize: 24, fontWeight: 800, letterSpacing: -0.3, marginBottom: 8 }}>
          Page not found
        </h1>
        <p style={{ color: "var(--mut)", fontSize: 14, lineHeight: 1.6, marginBottom: 24 }}>
          This page does not exist, or the link has expired. Check the address, or head back
          to your shop.
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <Link href="/dashboard" className="btn btn-primary" style={{ textDecoration: "none" }}>
            Go to dashboard
          </Link>
          <Link href="/" className="btn" style={{ textDecoration: "none" }}>
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}
