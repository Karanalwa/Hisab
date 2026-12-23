"use client";
import Link from "next/link";
import { useFormStatus } from "react-dom";

/**
 * Fixed message maps for auth redirect codes. Raw ?error= / ?msg= text is
 * NEVER rendered (spoofing / phishing-banner risk) — unknown codes fall
 * back to a generic message.
 */
export const AUTH_ERRORS: Record<string, string> = {
  invalid_credentials: "Email or password is incorrect. Please try again.",
  missing_fields: "Please fill in all the required fields.",
  auth_unavailable: "Sign-in is temporarily unavailable. Please try again in a few minutes.",
  signup_failed: "We could not create your account. If you already have one, try signing in instead.",
  weak_password: "Password is too weak — use at least 8 characters.",
  invalid_state: "Please select your shop's state.",
  mismatch: "The two passwords do not match.",
  reset_failed: "This reset link is invalid or has expired. Please request a new one.",
};

export const AUTH_MESSAGES: Record<string, string> = {
  account_created: "Account created. Please sign in.",
  password_updated: "Password updated. Please sign in with your new password.",
  reset_sent: "If an account exists for that email, a password-reset link is on its way. Check your inbox.",
};

export function AuthBanner({ error, msg }: { error?: string; msg?: string }) {
  const errText = error ? AUTH_ERRORS[error] || "Something went wrong. Please try again." : "";
  const msgText = msg ? AUTH_MESSAGES[msg] || "" : "";
  return (
    <>
      {msgText && (
        <p
          role="status"
          style={{
            background: "var(--green-soft)",
            color: "#047857",
            padding: "10px 14px",
            borderRadius: 10,
            fontSize: 13,
            marginBottom: 16,
            fontWeight: 600,
          }}
        >
          {msgText}
        </p>
      )}
      {errText && (
        <p
          role="alert"
          style={{
            background: "var(--red-soft)",
            color: "#b91c1c",
            padding: "10px 14px",
            borderRadius: 10,
            fontSize: 13,
            marginBottom: 16,
            fontWeight: 600,
          }}
        >
          {errText}
        </p>
      )}
    </>
  );
}

/** Submit button that disables itself while the form action runs (double-submit guard). */
export function SubmitButton({ children, busyText }: { children: React.ReactNode; busyText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      className="btn btn-primary"
      style={{ width: "100%", justifyContent: "center" }}
      type="submit"
      disabled={pending}
      aria-busy={pending}
    >
      {pending ? busyText || "Please wait…" : children}
    </button>
  );
}

export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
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
      <div className="card" style={{ width: "100%", maxWidth: 420, padding: 32 }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <Link href="/" aria-label="Hisab home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.svg"
              alt="Hisab logo"
              width={52}
              height={52}
              style={{ borderRadius: 14, display: "inline-block", marginBottom: 14 }}
            />
          </Link>
          <h1 style={{ fontSize: 24, fontWeight: 800, letterSpacing: -0.3 }}>{title}</h1>
          <p style={{ color: "var(--mut)", fontSize: 13.5, marginTop: 4 }}>{subtitle}</p>
        </div>
        {children}
        {footer}
        <p style={{ textAlign: "center", fontSize: 12, marginTop: 18, color: "var(--mut)" }}>
          <Link href="/terms" style={{ color: "var(--mut)" }}>
            Terms
          </Link>
          {" · "}
          <Link href="/privacy" style={{ color: "var(--mut)" }}>
            Privacy
          </Link>
        </p>
      </div>
    </div>
  );
}
