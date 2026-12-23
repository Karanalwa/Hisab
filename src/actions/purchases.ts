"use server";

import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import { revalidatePath } from "next/cache";
import { todayISO } from "@/lib/gst";
import {
  purchaseInput,
  friendlyDbError,
  isMissingFunctionError,
  type ActionResult,
} from "@/lib/validate";

export async function saveStockIn(formData: FormData): Promise<ActionResult> {
  const shop = await getShop();
  if (!shop) return { error: "Not authorized. Please sign in again." };
  const supabase = await createClient();

  const productId = String(formData.get("product_id") || "");
  const date = String(formData.get("date") || todayISO()).trim();
  const qtyRaw = String(formData.get("qty") ?? "").trim();
  const costRaw = String(formData.get("cost") ?? "").trim();
  const qty = qtyRaw === "" ? NaN : parseFloat(qtyRaw);
  const cost = costRaw === "" ? 0 : parseFloat(costRaw);
  const supplier = String(formData.get("supplier") || "").trim();
  const note = String(formData.get("note") || "").trim();

  if (!productId) return { error: "Select a product." };
  const invalid = purchaseInput({ date, qty, cost, supplier, note });
  if (invalid) return { error: invalid };

  const { data: product } = await supabase
    .from("products")
    .select("id,name,stock")
    .eq("id", productId)
    .eq("shop_id", shop.id)
    .single();
  if (!product) return { error: "Product not found." };

  // Preferred path: atomic RPC (inserts purchase + bumps stock together).
  const { error: rpcError } = await supabase.rpc("stock_in", {
    p_product_id: product.id,
    p_date: date,
    p_qty: qty,
    p_cost: cost,
    p_supplier: supplier,
    p_note: note,
  });

  if (rpcError && !isMissingFunctionError(rpcError)) {
    return { error: friendlyDbError(rpcError, "Could not record the stock-in.") };
  }

  if (rpcError) {
    // Pre-migration fallback: manual insert + stock update. Not atomic
    // (read-modify-write), but every step's error is surfaced.
    const { error: insError } = await supabase.from("purchases").insert({
      shop_id: shop.id,
      date,
      product_id: product.id,
      product_name: product.name,
      qty,
      cost,
      supplier,
      note,
    });
    if (insError)
      return { error: friendlyDbError(insError, "Could not record the stock-in.") };

    // Increase stock; refresh latest cost only when a cost was given
    // (a blank/0 cost must not wipe the known cost price).
    const patch: { stock: number; cost?: number } = {
      stock: (product.stock || 0) + qty,
    };
    if (cost > 0) patch.cost = cost;
    const { error: stockError } = await supabase
      .from("products")
      .update(patch)
      .eq("id", product.id)
      .eq("shop_id", shop.id);
    if (stockError)
      return {
        error:
          "Purchase was recorded but stock could not be updated. " +
          friendlyDbError(stockError, "Please adjust stock manually."),
      };
  }

  revalidatePath("/purchases");
  revalidatePath("/products");
  revalidatePath("/dashboard");
  return { ok: true };
}
