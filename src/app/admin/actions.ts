"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function saveNotice(_: string, form: FormData): Promise<string> {
  const clear = form.get("intent") === "clear";
  const message = clear ? "" : String(form.get("message") ?? "").trim();
  if (!clear && !message) return "Enter a notice before publishing.";
  if (message.length > 280) return "Keep the notice within 280 characters.";
  const client = await createClient();
  const { data, error } = await client.rpc("hisab_set_notice", {
    body: message, expected_revision: Number(form.get("revision")),
  });
  if (error) return "Could not save the notice. Check your admin access and try again.";
  revalidatePath("/admin");
  revalidatePath("/(app)", "layout");
  if (!data) return "The notice changed in another session. Refresh before editing.";
  return clear ? "Notice cleared." : "Notice published.";
}

export async function setAccess(_: string, form: FormData): Promise<string> {
  const kind = String(form.get("kind"));
  const target = String(form.get("target"));
  const action = String(form.get("action"));
  if (!["shop", "user"].includes(kind) || !["block", "activate"].includes(action)) return "Invalid action.";
  const db = await createClient();
  const { error } = await db.rpc("manage_access", { reason:String(form.get("reason")||"").trim(), kind, target_id: target, blocked: action === "block" });
  if (error) return "Access could not be changed. Refresh the directory and check your permissions.";
  revalidatePath("/admin");
  return action === "block" ? "Access blocked." : "Access activated.";
}
