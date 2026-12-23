"use server";

import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import { revalidatePath } from "next/cache";
import {
  customerInput,
  friendlyDbError,
  normalizeGstin,
  normalizePhone,
  stateFromGstin,
  type ActionResult,
} from "@/lib/validate";

export async function saveCustomer(formData: FormData): Promise<ActionResult> {
  const shop = await getShop();
  if (!shop) return { error: "Not authorized. Please sign in again." };
  const supabase = await createClient();
  const id = String(formData.get("id") || "");
  const gstin = normalizeGstin(String(formData.get("gstin") || ""));
  const phoneRaw = String(formData.get("phone") || "").trim();
  // State: explicit value wins; else derive from GSTIN; else shop's state
  // (an empty state used to silently default to intra-state billing).
  const state =
    String(formData.get("state") || "").trim() ||
    (gstin ? stateFromGstin(gstin) ?? "" : "") ||
    shop.state ||
    "";
  const row = {
    shop_id: shop.id,
    name: String(formData.get("name") || "").trim(),
    phone: phoneRaw ? normalizePhone(phoneRaw) : "",
    gstin,
    state,
    address: String(formData.get("address") || "").trim(),
  };
  const invalid = customerInput({ ...row, phone: phoneRaw });
  if (invalid) return { error: invalid };

  const { error } = id
    ? await supabase.from("customers").update(row).eq("id", id).eq("shop_id", shop.id)
    : await supabase.from("customers").insert(row);
  if (error) return { error: friendlyDbError(error, "Could not save the customer.") };

  revalidatePath("/customers");
  revalidatePath("/billing");
  return { ok: true };
}

export async function deleteCustomer(formData: FormData): Promise<ActionResult> {
  const shop = await getShop();
  if (!shop) return { error: "Not authorized. Please sign in again." };
  const id = String(formData.get("id") || "");
  if (!id) return { error: "Customer not found." };
  const supabase = await createClient();

  // Refuse to orphan invoices: a customer with billing history stays.
  const { count, error: countError } = await supabase
    .from("invoices")
    .select("id", { count: "exact", head: true })
    .eq("shop_id", shop.id)
    .eq("customer_id", id);
  if (countError)
    return { error: friendlyDbError(countError, "Could not check this customer's invoices.") };
  if (count && count > 0)
    return {
      error: `This customer has ${count} invoice${count === 1 ? "" : "s"} and cannot be deleted.`,
    };

  const { error } = await supabase
    .from("customers")
    .delete()
    .eq("id", id)
    .eq("shop_id", shop.id);
  if (error) return { error: friendlyDbError(error, "Could not delete the customer.") };
  revalidatePath("/customers");
  revalidatePath("/billing");
  return { ok: true };
}
