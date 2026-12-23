"use client";
import Link from "next/link";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      style={{
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        background: "var(--bg)",
      }}
    >
      <div className="card" style={{ width: "100%", maxWidth: 440, padding: 36, textAlign: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo.svg"
          alt="Hisab logo"
          width={56}
          height={56}
          style={{ borderRadius: 15, display: "inline-block", marginBottom: 16 }}
        />
        <h1 style={{ fontSize: 23, fontWeight: 800, letterSpacing: -0.3, marginBottom: 8 }}>
          Something went wrong
        </h1>
        <p style={{ color: "var(--mut)", fontSize: 14, lineHeight: 1.6, marginBottom: 24 }}>
          This page hit an unexpected error. Your saved data is safe — try again, and if it
          keeps happening, note the reference below and contact support.
        </p>
        {error.digest && (
          <p style={{ fontSize: 12, color: "var(--mut)", marginBottom: 20 }}>
            Reference: <code>{error.digest}</code>
          </p>
        )}
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button className="btn btn-primary" onClick={() => reset()}>
            Try again
          </button>
          <Link href="/dashboard" className="btn" style={{ textDecoration: "none" }}>
            Go to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
