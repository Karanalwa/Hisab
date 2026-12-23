import type { Metadata } from "next";
import { signIn } from "@/actions/auth";
import Link from "next/link";
import AuthShell, { AuthBanner, SubmitButton } from "@/components/AuthShell";
import { PasswordField } from "@/components/ui";

export const metadata: Metadata = { title: "Sign in — Hisab", robots: { index: false } };

/** Only same-site absolute paths may be honoured as a post-login destination. */
function safeNext(next?: string): string {
  if (!next) return "";
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "";
  return next;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; msg?: string; email?: string; next?: string }>;
}) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  return (
    <AuthShell
      title="Sign in to Hisab"
      subtitle="Open your shop workspace."
      footer={
        <p style={{ textAlign: "center", fontSize: 13.5, marginTop: 18, color: "var(--mut)" }}>
          New shop?{" "}
          <Link href="/signup" style={{ color: "var(--brand)", fontWeight: 700, textDecoration: "none" }}>
            Create an account
          </Link>
        </p>
      }
    >
      <AuthBanner error={sp.error} msg={sp.msg} />
      <form action={signIn}>
        {next && <input type="hidden" name="next" value={next} />}
        <div style={{ marginBottom: 14 }}>
          <label className="fld" htmlFor="login-email">
            Email
          </label>
          <input
            className="inp"
            id="login-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            defaultValue={sp.email || ""}
          />
        </div>
        <PasswordField
          id="login-password"
          name="password"
          label="Password"
          autoComplete="current-password"
        />
        <p style={{ textAlign: "right", fontSize: 13, margin: "2px 0 18px" }}>
          <Link href="/forgot-password" style={{ color: "var(--brand)", fontWeight: 600, textDecoration: "none" }}>
            Forgot password?
          </Link>
        </p>
        <SubmitButton busyText="Signing in…">Sign in</SubmitButton>
      </form>
    </AuthShell>
  );
}
