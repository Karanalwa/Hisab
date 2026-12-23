import type { Metadata } from "next";
import { requestPasswordReset } from "@/actions/auth";
import Link from "next/link";
import AuthShell, { AuthBanner, SubmitButton } from "@/components/AuthShell";

export const metadata: Metadata = { title: "Forgot password — Hisab", robots: { index: false } };

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; msg?: string; email?: string }>;
}) {
  const sp = await searchParams;
  return (
    <AuthShell
      title="Forgot password"
      subtitle="We will email you a link to set a new password"
      footer={
        <p style={{ textAlign: "center", fontSize: 13.5, marginTop: 18, color: "var(--mut)" }}>
          Remembered it?{" "}
          <Link href="/login" style={{ color: "var(--brand)", fontWeight: 700, textDecoration: "none" }}>
            Sign in
          </Link>
        </p>
      }
    >
      <AuthBanner error={sp.error} msg={sp.msg} />
      <form action={requestPasswordReset}>
        <div style={{ marginBottom: 18 }}>
          <label className="fld" htmlFor="forgot-email">
            Email
          </label>
          <input
            className="inp"
            id="forgot-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            defaultValue={sp.email || ""}
          />
        </div>
        <SubmitButton busyText="Sending…">Send reset link</SubmitButton>
      </form>
    </AuthShell>
  );
}
