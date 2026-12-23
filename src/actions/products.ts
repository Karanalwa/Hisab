"use server";

import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import { revalidatePath } from "next/cache";
import {
  productInput,
  friendlyDbError,
  type ActionResult,
} from "@/lib/validate";

/** Parse a form number; NaN (blank/garbage) becomes NaN so validation can
 *  reject it instead of silently saving 0. Blank optional fields -> 0. */
function num(v: FormDataEntryValue | null, blankIsZero = false): number {
  const s = String(v ?? "").trim();
  if (s === "") return blankIsZero ? 0 : NaN;
  return parseFloat(s);
}

export async function saveProduct(formData: FormData): Promise<ActionResult> {
  const shop = await getShop();
  if (!shop) return { error: "Not authorized. Please sign in again." };
  const supabase = await createClient();
  const id = String(formData.get("id") || "");
  const row = {
    shop_id: shop.id,
    name: String(formData.get("name") || "").trim(),
    hsn: String(formData.get("hsn") || "").trim(),
    unit: String(formData.get("unit") || "pcs").trim() || "pcs",
    price: num(formData.get("price")),
    gst: num(formData.get("gst")),
    stock: num(formData.get("stock"), true),
    low: num(formData.get("low"), true),
    cost: num(formData.get("cost"), true),
  };
  const invalid = productInput(row);
  if (invalid) return { error: invalid };

  const { error } = id
    ? await supabase.from("products").update(row).eq("id", id).eq("shop_id", shop.id)
    : await supabase.from("products").insert(row);
  if (error) return { error: friendlyDbError(error, "Could not save the product.") };

  revalidatePath("/products");
  revalidatePath("/billing");
  return { ok: true };
}

export async function deleteProduct(formData: FormData): Promise<ActionResult> {
  const shop = await getShop();
  if (!shop) return { error: "Not authorized. Please sign in again." };
  const id = String(formData.get("id") || "");
  if (!id) return { error: "Product not found." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("products")
    .delete()
    .eq("id", id)
    .eq("shop_id", shop.id);
  if (error) return { error: friendlyDbError(error, "Could not delete the product.") };
  revalidatePath("/products");
  revalidatePath("/billing");
  return { ok: true };
}
