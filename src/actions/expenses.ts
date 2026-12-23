"use server";

import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import { revalidatePath } from "next/cache";
import { todayISO } from "@/lib/gst";
import {
  expenseInput,
  friendlyDbError,
  type ActionResult,
} from "@/lib/validate";

/**
 * Expense actions NEVER throw: a thrown server-action error (e.g. the
 * expenses table missing pre-migration) crashed the whole page with a
 * client-side exception. Errors come back as { error } for the UI to show.
 */
export async function saveExpense(formData: FormData): Promise<ActionResult> {
  const shop = await getShop();
  if (!shop) return { error: "Not authorized. Please sign in again." };
  const supabase = await createClient();

  const id = String(formData.get("id") || "");
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const payload = {
    shop_id: shop.id,
    date: String(formData.get("date") || todayISO()).trim(),
    category: String(formData.get("category") || "Other").trim() || "Other",
    amount: amountRaw === "" ? NaN : parseFloat(amountRaw),
    description: String(formData.get("description") || "").trim(),
  };
  const invalid = expenseInput(payload);
  if (invalid) return { error: invalid };

  const { error } = id
    ? await supabase.from("expenses").update(payload).eq("id", id).eq("shop_id", shop.id)
    : await supabase.from("expenses").insert(payload);
  if (error) return { error: friendlyDbError(error, "Could not save the expense.") };

  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function deleteExpense(formData: FormData): Promise<ActionResult> {
  const shop = await getShop();
  if (!shop) return { error: "Not authorized. Please sign in again." };
  const id = String(formData.get("id") || "");
  if (!id) return { error: "Expense not found." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("expenses")
    .delete()
    .eq("id", id)
    .eq("shop_id", shop.id);
  if (error) return { error: friendlyDbError(error, "Could not delete the expense.") };
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  return { ok: true };
}
