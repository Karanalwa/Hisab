"use server";

import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import { revalidatePath } from "next/cache";
import { todayISO } from "@/lib/gst";
import {
  friendlyDbError,
  isMissingFunctionError,
  isValidISODate,
  type ActionResult,
} from "@/lib/validate";

export async function saveStockAdjustment(formData: FormData): Promise<ActionResult> {
  const shop = await getShop();
  if (!shop) return { error: "Not authorized. Please sign in again." };
  const supabase = await createClient();

  const productId = String(formData.get("product_id") || "");
  const date = String(formData.get("date") || todayISO()).trim();
  const qtyRaw = String(formData.get("qty_change") ?? "").trim();
  const qtyChange = qtyRaw === "" ? NaN : parseFloat(qtyRaw);
  const reason = String(formData.get("reason") || "other").trim() || "other";
  const note = String(formData.get("note") || "").trim();

  if (!productId) return { error: "Select a product." };
  if (!isValidISODate(date)) return { error: "Enter a valid date." };
  if (!Number.isFinite(qtyChange) || qtyChange === 0)
    return { error: "Quantity change cannot be zero." };

  const { data: prod } = await supabase
    .from("products")
    .select("name, stock")
    .eq("id", productId)
    .eq("shop_id", shop.id)
    .single();
  if (!prod) return { error: "Product not found." };
  if ((prod.stock || 0) + qtyChange < 0)
    return { error: "Adjustment would make stock negative." };

  // Preferred path: atomic RPC (records adjustment + moves stock together).
  const { error: rpcError } = await supabase.rpc("stock_adjust", {
    p_product_id: productId,
    p_date: date,
    p_qty_change: qtyChange,
    p_reason: reason,
    p_note: note,
  });

  if (rpcError && !isMissingFunctionError(rpcError)) {
    return { error: friendlyDbError(rpcError, "Could not save the adjustment.") };
  }

  if (rpcError) {
    // Pre-migration fallback: manual insert + stock update with error checks.
    const { error: adjError } = await supabase.from("stock_adjustments").insert({
      shop_id: shop.id,
      date,
      product_id: productId,
      product_name: prod.name,
      qty_change: qtyChange,
      reason,
      note,
    });
    if (adjError)
      return { error: friendlyDbError(adjError, "Could not save the adjustment.") };

    const { error: stockError } = await supabase
      .from("products")
      .update({ stock: (prod.stock || 0) + qtyChange })
      .eq("id", productId)
      .eq("shop_id", shop.id);
    if (stockError)
      return {
        error:
          "Adjustment was recorded but stock could not be updated. " +
          friendlyDbError(stockError, "Please check the product stock."),
      };
  }

  revalidatePath("/products");
  revalidatePath("/dashboard");
  return { ok: true };
}
