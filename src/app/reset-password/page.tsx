import type { Metadata } from "next";
import { updatePassword } from "@/actions/auth";
import Link from "next/link";
import AuthShell, { AuthBanner, SubmitButton } from "@/components/AuthShell";
import { PasswordField } from "@/components/ui";

export const metadata: Metadata = { title: "Set a new password — Hisab", robots: { index: false } };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; msg?: string }>;
}) {
  const sp = await searchParams;
  return (
    <AuthShell
      title="Set a new password"
      subtitle="Choose a new password for your Hisab account"
      footer={
        <p style={{ textAlign: "center", fontSize: 13.5, marginTop: 18, color: "var(--mut)" }}>
          Link expired?{" "}
          <Link
            href="/forgot-password"
            style={{ color: "var(--brand)", fontWeight: 700, textDecoration: "none" }}
          >
            Request a new reset link
          </Link>
        </p>
      }
    >
      <AuthBanner error={sp.error} msg={sp.msg} />
      <form action={updatePassword}>
        <PasswordField
          id="reset-password"
          name="password"
          label="New password"
          autoComplete="new-password"
          minLength={8}
          hint="At least 8 characters. Use a mix of letters and numbers."
        />
        <PasswordField
          id="reset-confirm"
          name="confirm_password"
          label="Confirm new password"
          autoComplete="new-password"
          minLength={8}
        />
        <div style={{ marginTop: 6 }}>
          <SubmitButton busyText="Updating…">Update password</SubmitButton>
        </div>
      </form>
    </AuthShell>
  );
}
