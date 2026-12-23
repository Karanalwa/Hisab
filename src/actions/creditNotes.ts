"use server";

import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import { revalidatePath } from "next/cache";
import { round2, todayISO } from "@/lib/gst";
import type { InvoiceItem } from "@/lib/types";
import {
  friendlyDbError,
  isMissingTableError,
  isValidISODate,
} from "@/lib/validate";

export type ReturnItem = {
  productId: string;
  name: string;
  price: number;
  gst: number;
  qty: number;
};

/**
 * Create a credit note (sales return) against an invoice.
 *
 * The refund total is recomputed HERE from the original invoice lines —
 * pro-rata on each line's billed amount, so line discounts and no-tax
 * bills are honoured (previously the client total ignored both). Return
 * quantities are capped at billed qty minus what's already been returned
 * on earlier credit notes. The computed total is passed to the RPC;
 * post-migration the RPC recomputes and its value wins.
 */
export async function createCreditNote(formData: FormData) {
  const shop = await getShop();
  if (!shop) throw new Error("Not authorized");
  const supabase = await createClient();

  const invoiceId = String(formData.get("invoice_id") || "");
  const date = String(formData.get("date") || todayISO()).trim();
  const reason = String(formData.get("reason") || "").trim();
  const note = String(formData.get("note") || "").trim();
  if (!invoiceId) throw new Error("Invoice not found");
  if (!isValidISODate(date)) throw new Error("Enter a valid date for the return.");

  let items: ReturnItem[];
  try {
    items = JSON.parse(String(formData.get("items") || "[]")) as ReturnItem[];
  } catch {
    throw new Error("Return items could not be read. Please try again.");
  }
  if (!Array.isArray(items) || !items.length)
    throw new Error("No items selected for return");

  const { data: invoice, error: invError } = await supabase
    .from("invoices")
    .select("id,items,no_tax")
    .eq("id", invoiceId)
    .eq("shop_id", shop.id)
    .single();
  if (invError || !invoice) throw new Error("Invoice not found");

  const origLines = (invoice.items || []) as InvoiceItem[];

  // Quantities already returned on earlier credit notes for this invoice.
  const alreadyReturned = new Map<string, number>();
  const { data: priorNotes, error: notesError } = await supabase
    .from("credit_notes")
    .select("items")
    .eq("shop_id", shop.id)
    .eq("invoice_id", invoiceId);
  if (notesError && !isMissingTableError(notesError))
    throw new Error(friendlyDbError(notesError, "Could not check earlier returns."));
  for (const cn of priorNotes || []) {
    for (const l of (cn.items || []) as InvoiceItem[]) {
      const key = lineKey(l.productId, l.name);
      alreadyReturned.set(key, (alreadyReturned.get(key) || 0) + (l.qty || 0));
    }
  }

  // Aggregate requested qty per line (same item may appear twice).
  const requested = new Map<string, { item: ReturnItem; qty: number }>();
  for (const it of items) {
    if (!it || typeof it.name !== "string" || !it.name.trim())
      throw new Error("One of the return items is invalid.");
    if (!Number.isFinite(it.qty) || it.qty <= 0)
      throw new Error(`Return quantity for "${it.name}" must be more than zero.`);
    const key = lineKey(it.productId, it.name);
    const prev = requested.get(key);
    if (prev) prev.qty += it.qty;
    else requested.set(key, { item: it, qty: it.qty });
  }

  let total = 0;
  const rpcItems: ReturnItem[] = [];
  for (const [key, { item, qty }] of requested) {
    const orig = origLines.find((l) => lineKey(l.productId, l.name) === key);
    if (!orig)
      throw new Error(`"${item.name}" was not on this invoice and cannot be returned against it.`);

    const returnable = round2((orig.qty || 0) - (alreadyReturned.get(key) || 0));
    if (qty > returnable + 0.001)
      throw new Error(
        returnable > 0
          ? `Only ${returnable} of "${orig.name}" can still be returned (${orig.qty} billed).`
          : `"${orig.name}" has already been fully returned.`
      );

    // Pro-rata share of the line's billed amount (taxable + GST, after
    // discount). Fall back to recomputing from price/disc/gst for old
    // invoices whose lines lack stored amounts.
    const lineAmount =
      orig.amount ??
      round2(
        orig.qty *
          orig.price *
          (1 - (orig.disc || 0) / 100) *
          (1 + (invoice.no_tax ? 0 : orig.gst || 0) / 100)
      );
    total += orig.qty > 0 ? (lineAmount * qty) / orig.qty : 0;

    // Send the ORIGINAL line's price/gst, not client-supplied values.
    rpcItems.push({
      productId: orig.productId || item.productId || "",
      name: orig.name,
      price: orig.price,
      gst: invoice.no_tax ? 0 : orig.gst || 0,
      qty,
    });
  }
  total = round2(total);
  if (total < 0) throw new Error("Return total cannot be negative.");

  const { data, error } = await supabase.rpc("create_credit_note", {
    p_invoice_id: invoiceId,
    p_date: date,
    p_items: rpcItems,
    p_total: total,
    p_reason: reason,
    p_note: note,
  });
  if (error) throw new Error(friendlyDbError(error, "Could not create the credit note."));

  revalidatePath("/invoices");
  revalidatePath(`/invoices/${invoiceId}/print`);
  revalidatePath("/dashboard");
  revalidatePath("/dues");
  revalidatePath("/products");
  return data;
}

function lineKey(productId: string | undefined | null, name: string): string {
  return productId ? `id:${productId}` : `name:${(name || "").trim().toLowerCase()}`;
}
