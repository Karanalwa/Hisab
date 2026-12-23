"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { isValidEmail } from "@/lib/validate";
import { INDIAN_STATES } from "@/lib/states";

/**
 * Auth actions redirect with FIXED error/msg codes only — never reflected
 * provider text (spoofing risk) and never anything that reveals whether an
 * account exists (enumeration). The login/signup pages map codes to copy.
 * Non-secret fields (email, shop_name, state) are echoed back as query
 * params so the form can prefill instead of clearing everything.
 */

function prefill(params: Record<string, string>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `&${s}` : "";
}

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  if (!email || !password) {
    redirect(`/login?error=missing_fields${prefill({ email })}`);
  }
  if (!isValidEmail(email)) {
    redirect(`/login?error=invalid_credentials${prefill({ email })}`);
  }
  // NOTE: no password-length rule on sign-in — existing accounts may have
  // shorter passwords; the >= 8 rule applies to sign-up / reset only.
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    // Distinguish "service unreachable" from "wrong credentials" without
    // leaking whether the account exists.
    const status = (error as { status?: number }).status;
    const code =
      status === 0 || (status !== undefined && status >= 500)
        ? "auth_unavailable"
        : "invalid_credentials";
    redirect(`/login?error=${code}${prefill({ email })}`);
  }
  // Honour a safe internal ?next= (set by middleware) so users land where
  // they were headed; anything else goes to the dashboard.
  const next = String(formData.get("next") || "");
  redirect(/^\/(?!\/)[A-Za-z0-9\-._~!$&'()*+,;=:@%/?#]*$/.test(next) ? next : "/dashboard");
}

export async function signUp(formData: FormData) {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  const shop_name = String(formData.get("shop_name") || "").trim();
  const state = String(formData.get("state") || "").trim();
  const back = prefill({ email, shop_name, state });

  if (!email || !password || !shop_name || !state) {
    redirect(`/signup?error=missing_fields${back}`);
  }
  if (!isValidEmail(email)) {
    redirect(`/signup?error=signup_failed${back}`);
  }
  if (!INDIAN_STATES.includes(state)) {
    redirect(`/signup?error=invalid_state${back}`);
  }
  if (password.length < 8) {
    redirect(`/signup?error=weak_password${back}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { shop_name, state } },
  });
  // Any provider failure (including "already registered") maps to the same
  // generic code so signup can't be used to enumerate accounts.
  if (error) redirect(`/signup?error=signup_failed${back}`);
  redirect("/login?msg=account_created");
}

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") || "").trim();
  if (email && isValidEmail(email)) {
    try {
      const supabase = await createClient();
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
      let redirectTo: string | undefined;
      if (siteUrl) {
        redirectTo = `${siteUrl}/reset-password`;
      } else {
        const h = await headers();
        const host = h.get("x-forwarded-host") || h.get("host");
        const proto = h.get("x-forwarded-proto") || "https";
        if (host) redirectTo = `${proto}://${host}/reset-password`;
      }
      await supabase.auth.resetPasswordForEmail(
        email,
        redirectTo ? { redirectTo } : undefined
      );
    } catch {
      // Swallow: response must be identical whether or not the account
      // exists / the mail was sent.
    }
  }
  redirect("/forgot-password?msg=reset_sent");
}

export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") || "");
  const confirm = String(formData.get("confirm_password") || "");
  if (password.length < 8) {
    redirect("/reset-password?error=weak_password");
  }
  if (confirm && password !== confirm) {
    redirect("/reset-password?error=mismatch");
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect("/reset-password?error=reset_failed");
  redirect("/login?msg=password_updated");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // Service-worker / cache clearing on sign-out is handled client-side.
  redirect("/login");
}
