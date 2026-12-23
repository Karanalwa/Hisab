"use server";

import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import { revalidatePath } from "next/cache";
import { todayISO } from "@/lib/gst";
import {
  friendlyDbError,
  isValidISODate,
  type ActionResult,
} from "@/lib/validate";

function amount(v: FormDataEntryValue | null): number {
  const s = String(v ?? "").trim();
  return s === "" ? 0 : parseFloat(s);
}

export async function saveCashRegister(formData: FormData): Promise<ActionResult> {
  const shop = await getShop();
  if (!shop) return { error: "Not authorized. Please sign in again." };
  const supabase = await createClient();

  const date = String(formData.get("date") || todayISO()).trim();
  const opening = amount(formData.get("opening"));
  const expenses = amount(formData.get("expenses"));
  const closing = amount(formData.get("closing"));
  const notes = String(formData.get("notes") || "").trim();

  if (!isValidISODate(date)) return { error: "Enter a valid date." };
  for (const [label, v] of [
    ["Opening balance", opening],
    ["Expenses", expenses],
    ["Closing balance", closing],
  ] as const) {
    if (!Number.isFinite(v) || v < 0)
      return { error: `${label} cannot be negative.` };
  }

  const { error } = await supabase.from("cash_register").upsert(
    { shop_id: shop.id, date, opening, expenses, closing, notes },
    { onConflict: "shop_id,date" }
  );
  if (error) return { error: friendlyDbError(error, "Could not save the cash register.") };

  revalidatePath("/register");
  return { ok: true };
}
