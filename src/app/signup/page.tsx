import type { Metadata } from "next";
import { signUp } from "@/actions/auth";
import { INDIAN_STATES } from "@/lib/states";
import Link from "next/link";
import AuthShell, { AuthBanner, SubmitButton } from "@/components/AuthShell";
import { PasswordField } from "@/components/ui";

export const metadata: Metadata = { title: "Create your shop — Hisab", robots: { index: false } };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    msg?: string;
    email?: string;
    shop_name?: string;
    state?: string;
  }>;
}) {
  const sp = await searchParams;
  const prefillState = sp.state && INDIAN_STATES.includes(sp.state) ? sp.state : "";
  return (
    <AuthShell
      title="Create your shop"
      subtitle="Start billing in minutes"
      footer={
        <p style={{ textAlign: "center", fontSize: 13.5, marginTop: 18, color: "var(--mut)" }}>
          Already have an account?{" "}
          <Link href="/login" style={{ color: "var(--brand)", fontWeight: 700, textDecoration: "none" }}>
            Sign in
          </Link>
        </p>
      }
    >
      <AuthBanner error={sp.error} msg={sp.msg} />
      <form action={signUp}>
        <div style={{ marginBottom: 14 }}>
          <label className="fld" htmlFor="signup-shop">
            Shop name
          </label>
          <input
            className="inp"
            id="signup-shop"
            name="shop_name"
            required
            autoComplete="organization"
            defaultValue={sp.shop_name || ""}
          />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label className="fld" htmlFor="signup-state">
            State (for GST)
          </label>
          <select className="inp" id="signup-state" name="state" required defaultValue={prefillState}>
            <option value="" disabled>
              Select state…
            </option>
            {INDIAN_STATES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div style={{ marginBottom: 14 }}>
          <label className="fld" htmlFor="signup-email">
            Email
          </label>
          <input
            className="inp"
            id="signup-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            defaultValue={sp.email || ""}
          />
        </div>
        <PasswordField
          id="signup-password"
          name="password"
          label="Password"
          autoComplete="new-password"
          minLength={8}
          hint="At least 8 characters. Use a mix of letters and numbers."
        />
        <label
          htmlFor="signup-terms"
          style={{
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
            fontSize: 13,
            color: "var(--mut)",
            margin: "4px 0 18px",
            cursor: "pointer",
            minHeight: 44,
          }}
        >
          <input
            id="signup-terms"
            name="terms"
            type="checkbox"
            required
            style={{ width: 18, height: 18, marginTop: 1, accentColor: "var(--brand)", flexShrink: 0 }}
          />
          <span>
            I agree to the{" "}
            <Link href="/terms" target="_blank" style={{ color: "var(--brand)", fontWeight: 600 }}>
              Terms of Service
            </Link>{" "}
            and{" "}
            <Link href="/privacy" target="_blank" style={{ color: "var(--brand)", fontWeight: 600 }}>
              Privacy Policy
            </Link>
            .
          </span>
        </label>
        <SubmitButton busyText="Creating account…">Create account</SubmitButton>
      </form>
    </AuthShell>
  );
}
