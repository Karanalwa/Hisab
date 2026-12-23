"use server";

import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import { computeBill, isInterState, invoiceDue, round2, todayISO } from "@/lib/gst";
import type { InvoiceItem, Payment, Shop } from "@/lib/types";
import { revalidatePath } from "next/cache";
import {
  PAY_MODES,
  PAYMENT_MODES,
  cartLines,
  friendlyDbError,
  isMissingTableError,
  isValidISODate,
  isValidPhone,
  normalizePhone,
  paymentAmount,
  stateFromGstin,
  type ActionResult,
} from "@/lib/validate";

export type NewSalePayload = {
  customerId: string | null;
  walkInName?: string;
  walkInPhone?: string;
  items: InvoiceItem[];
  payMode: string; // Cash | UPI | Card | Credit
  noTax: boolean;
  /**
   * Amount actually collected at the counter.
   * - undefined + non-Credit mode  -> fully paid (old behaviour)
   * - undefined + Credit           -> nothing paid
   * - provided (0..total)          -> that much paid, remainder stays due.
   *   Works with Credit too (part-paid credit sale); the payment entry's
   *   mode is recorded as Cash when payMode is Credit.
   */
  paidAmount?: number;
  /** Extra bill-level discount %, 0..100, applied in computeBill. */
  billDiscPct?: number;
};

type CustomerRow = {
  id: string | null;
  name: string;
  gstin: string;
  state: string;
  phone: string;
  address: string;
};

type Supabase = Awaited<ReturnType<typeof createClient>>;

class BillingError extends Error {}

function validatePayloadBasics(payload: NewSalePayload) {
  if (!PAY_MODES.includes(payload.payMode))
    throw new BillingError("Select a valid payment mode.");
  const cartError = cartLines(payload.items, payload.noTax);
  if (cartError) throw new BillingError(cartError);
  const disc = payload.billDiscPct ?? 0;
  if (!Number.isFinite(disc) || disc < 0 || disc > 100)
    throw new BillingError("Bill discount must be between 0 and 100%.");
  if (
    payload.paidAmount !== undefined &&
    (!Number.isFinite(payload.paidAmount) || payload.paidAmount < 0)
  )
    throw new BillingError("Paid amount cannot be negative.");
  if (payload.walkInPhone?.trim() && !isValidPhone(payload.walkInPhone))
    throw new BillingError("Enter a valid 10-digit mobile number for the customer.");
}

/**
 * Resolve the customer for a sale.
 * - customerId given: must exist in THIS shop, else throw (previously an
 *   invalid/other-shop id silently became a walk-in sale).
 * - walk-in name given: reuse an existing customer with the same phone
 *   (dedupe), otherwise create one. Insert failure throws.
 * - neither: null (anonymous walk-in).
 */
async function resolveCustomer(
  supabase: Supabase,
  shop: Shop,
  payload: NewSalePayload
): Promise<CustomerRow | null> {
  if (payload.customerId) {
    const { data, error } = await supabase
      .from("customers")
      .select("id,name,gstin,state,phone,address")
      .eq("id", payload.customerId)
      .eq("shop_id", shop.id)
      .single();
    if (error || !data)
      throw new BillingError("Selected customer was not found. Please pick the customer again.");
    return data;
  }

  const name = payload.walkInName?.trim();
  if (!name) return null;
  const phone = payload.walkInPhone?.trim()
    ? normalizePhone(payload.walkInPhone)
    : "";

  if (phone) {
    const { data: existing } = await supabase
      .from("customers")
      .select("id,name,gstin,state,phone,address")
      .eq("shop_id", shop.id)
      .eq("phone", phone)
      .limit(1);
    if (existing && existing.length) return existing[0];
  }

  const { data, error } = await supabase
    .from("customers")
    .insert({
      shop_id: shop.id,
      name,
      phone,
      gstin: "",
      state: shop.state,
      address: "",
    })
    .select("id,name,gstin,state,phone,address")
    .single();
  if (error || !data)
    throw new BillingError(friendlyDbError(error, "Could not save the customer."));
  return data;
}

/**
 * Effective customer state for inter/intra-state determination.
 * If the customer has a GSTIN, its state code is authoritative (a stored
 * state that disagrees with the GSTIN would produce the wrong tax type);
 * otherwise fall back to the stored state, then the shop's state.
 */
function effectiveCustomerState(customer: CustomerRow | null, shop: Shop): string {
  if (!customer) return shop.state;
  const fromGstin = customer.gstin ? stateFromGstin(customer.gstin) : null;
  return fromGstin || customer.state || shop.state;
}

/**
 * Verify every cart line that references a product belongs to this shop and
 * has enough stock. `alreadyBilled` (productId -> qty on the invoice being
 * edited) is added back, since editing re-bills those units.
 * Lines without a productId (ad-hoc items) skip the stock check.
 */
async function checkStock(
  supabase: Supabase,
  shop: Shop,
  items: InvoiceItem[],
  alreadyBilled: Map<string, number> = new Map()
) {
  const wanted = new Map<string, number>();
  for (const l of items) {
    if (l.productId) wanted.set(l.productId, (wanted.get(l.productId) || 0) + l.qty);
  }
  if (!wanted.size) return;

  const { data: products, error } = await supabase
    .from("products")
    .select("id,name,stock")
    .eq("shop_id", shop.id)
    .in("id", [...wanted.keys()]);
  if (error) throw new BillingError(friendlyDbError(error, "Could not check stock."));

  const byId = new Map((products || []).map((p) => [p.id, p]));
  for (const [productId, qty] of wanted) {
    const p = byId.get(productId);
    if (!p)
      throw new BillingError("One of the items is no longer in your product list. Please remove it and add it again.");
    const available = (p.stock || 0) + (alreadyBilled.get(productId) || 0);
    if (qty > available)
      throw new BillingError(
        `Not enough stock for "${p.name}": ${available} available, ${qty} in cart.`
      );
  }
}

/** Paid amount + payment entries for a new invoice (see NewSalePayload). */
function initialPayment(payload: NewSalePayload, total: number) {
  let paid: number;
  if (payload.paidAmount !== undefined) {
    if (payload.paidAmount > total + 0.01)
      throw new BillingError(
        `Paid amount (₹${payload.paidAmount.toFixed(2)}) is more than the bill total (₹${total.toFixed(2)}).`
      );
    paid = round2(Math.min(payload.paidAmount, total));
  } else {
    paid = payload.payMode === "Credit" ? 0 : total;
  }
  const mode = payload.payMode === "Credit" ? "Cash" : payload.payMode;
  const payments: Payment[] =
    paid > 0 ? [{ date: todayISO(), amount: paid, mode }] : [];
  return { paid, payments };
}

async function createSale(payload: NewSalePayload) {
  const shop = await getShop();
  if (!shop) throw new BillingError("Not authorized");
  const supabase = await createClient();

  validatePayloadBasics(payload);
  const customer = await resolveCustomer(supabase, shop, payload);
  if (payload.payMode === "Credit" && !customer) {
    throw new BillingError("Enter a customer name for a credit sale");
  }
  await checkStock(supabase, shop, payload.items);

  const custState = effectiveCustomerState(customer, shop);
  const inter = isInterState(custState, shop.state);
  const bill = computeBill(payload.items, inter, payload.noTax, payload.billDiscPct ?? 0);
  const { paid, payments } = initialPayment(payload, bill.total);

  const { data, error } = await supabase.rpc("create_invoice", {
    p_date: todayISO(),
    p_customer_id: customer?.id ?? null,
    p_customer_name: customer?.name ?? "Walk-in Customer",
    p_customer_gstin: customer?.gstin ?? "",
    p_customer_state: custState,
    p_customer_phone: customer?.phone ?? "",
    p_customer_address: customer?.address ?? "",
    p_items: bill.lines,
    p_inter_state: inter,
    p_no_tax: payload.noTax,
    p_taxable: bill.taxable,
    p_cgst: bill.cgst,
    p_sgst: bill.sgst,
    p_igst: bill.igst,
    p_round: bill.round,
    p_total: bill.total,
    p_pay_mode: payload.payMode,
    p_paid: paid,
    p_payments: payments,
  });
  if (error) throw new BillingError(friendlyDbError(error, "Could not create the invoice."));

  revalidatePath("/invoices");
  revalidatePath("/products");
  revalidatePath("/dashboard");
  revalidatePath("/dues");
  return data; // the created invoice row
}

async function updateSale(payload: NewSalePayload & { id: string }) {
  const shop = await getShop();
  if (!shop) throw new BillingError("Not authorized");
  const supabase = await createClient();

  validatePayloadBasics(payload);

  const { data: existing, error: exError } = await supabase
    .from("invoices")
    .select("date, items, paid, payments, pay_mode")
    .eq("id", payload.id)
    .eq("shop_id", shop.id)
    .single();
  if (exError || !existing) throw new BillingError("Invoice not found");

  const customer = await resolveCustomer(supabase, shop, payload);
  if (payload.payMode === "Credit" && !customer) {
    throw new BillingError("Enter a customer name for a credit sale");
  }

  // Units already billed on this invoice are available again for the edit.
  const alreadyBilled = new Map<string, number>();
  for (const l of (existing.items || []) as InvoiceItem[]) {
    if (l.productId)
      alreadyBilled.set(l.productId, (alreadyBilled.get(l.productId) || 0) + (l.qty || 0));
  }
  await checkStock(supabase, shop, payload.items, alreadyBilled);

  const custState = effectiveCustomerState(customer, shop);
  const inter = isInterState(custState, shop.state);
  const bill = computeBill(payload.items, inter, payload.noTax, payload.billDiscPct ?? 0);

  // An edit never collects money. Pass the stored values verbatim for older RPC installations.
  const payments: Payment[] = existing.payments || [];
  const paid = existing.paid ?? 0;
  if (paid > bill.total) return { error: "The invoice total cannot be less than its recorded payments." };

  const notes = await supabase.from("credit_notes").select("id")
    .eq("shop_id", shop.id).eq("invoice_id", payload.id).limit(1);
  if (notes.error) return { error: "Could not verify invoice returns. Refresh and try again." };
  if (notes.data?.length) return { error: "Invoices with recorded returns cannot be edited." };

  const { data, error } = await supabase.rpc("update_invoice", {
    p_id: payload.id,
    p_customer_id: customer?.id ?? null,
    p_customer_name: customer?.name ?? "Walk-in Customer",
    p_customer_gstin: customer?.gstin ?? "",
    p_customer_state: custState,
    p_customer_phone: customer?.phone ?? "",
    p_customer_address: customer?.address ?? "",
    p_items: bill.lines,
    p_inter_state: inter,
    p_no_tax: payload.noTax,
    p_taxable: bill.taxable,
    p_cgst: bill.cgst,
    p_sgst: bill.sgst,
    p_igst: bill.igst,
    p_round: bill.round,
    p_total: bill.total,
    p_pay_mode: payload.payMode,
    p_paid: paid,
    p_payments: payments,
  });
  if (error) return { error: friendlyDbError(error, "Could not update the invoice.") };

  revalidatePath("/invoices");
  revalidatePath("/products");
  revalidatePath("/dashboard");
  revalidatePath("/dues");
  revalidatePath(`/invoices/${payload.id}/print`);
  return data;
}

async function runSaleAction(action: () => Promise<{ id: string } | { error: string }>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof BillingError) return { error: error.message };
    throw error;
  }
}

export async function createInvoice(payload: NewSalePayload) {
  return runSaleAction(() => createSale(payload));
}

export async function updateInvoice(payload: NewSalePayload & { id: string }) {
  return runSaleAction(() => updateSale(payload));
}

/**
 * Record a due-collection payment. Returns { error } instead of throwing.
 * Validates against the live due (total - credit notes - paid) before
 * calling the RPC, so overpayment is rejected even pre-migration.
 */
export async function addPayment(formData: FormData): Promise<ActionResult> {
  const shop = await getShop();
  if (!shop) return { error: "Not authorized. Please sign in again." };
  const supabase = await createClient();

  const invoiceId = String(formData.get("invoice_id") || "");
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const amount = amountRaw === "" ? NaN : parseFloat(amountRaw);
  const mode = String(formData.get("mode") || "Cash").trim();
  const date = String(formData.get("date") || todayISO()).trim();

  if (!invoiceId) return { error: "Invoice not found." };
  if (!PAYMENT_MODES.includes(mode)) return { error: "Select a valid payment mode." };
  if (!isValidISODate(date)) return { error: "Enter a valid date." };

  const { data: invoice, error: invError } = await supabase
    .from("invoices")
    .select("id,total,paid")
    .eq("id", invoiceId)
    .eq("shop_id", shop.id)
    .single();
  if (invError || !invoice) return { error: "Invoice not found." };

  // Credit notes reduce what's due; ignore if the table doesn't exist yet.
  let creditTotal = 0;
  const { data: notes, error: notesError } = await supabase
    .from("credit_notes")
    .select("total")
    .eq("shop_id", shop.id)
    .eq("invoice_id", invoiceId);
  if (!notesError && notes)
    creditTotal = notes.reduce((s, n) => s + (n.total || 0), 0);

  const due = invoiceDue(invoice, creditTotal);
  const invalid = paymentAmount(amount, due);
  if (invalid) return { error: invalid };

  const { error } = await supabase.rpc("add_payment", {
    p_invoice_id: invoiceId,
    p_amount: round2(amount),
    p_mode: mode,
    p_date: date,
  });
  if (error) return { error: friendlyDbError(error, "Could not record the payment.") };

  revalidatePath("/dues");
  revalidatePath("/invoices");
  revalidatePath("/dashboard");
  return { ok: true };
}

/**
 * Delete an invoice and put its stock back.
 * Manual implementation (not the delete_invoice RPC) so behaviour is
 * identical before and after the migration, with no double-restore risk.
 * Refuses when credit notes exist — those must stay auditable; use a
 * return/credit note instead of deleting.
 */
export async function deleteInvoice(formData: FormData): Promise<ActionResult> {
  const shop = await getShop();
  if (!shop) return { error: "Not authorized. Please sign in again." };
  const id = String(formData.get("id") || "");
  if (!id) return { error: "Invoice not found." };
  const supabase = await createClient();

  const { data: invoice, error: invError } = await supabase
    .from("invoices")
    .select("id,items")
    .eq("id", id)
    .eq("shop_id", shop.id)
    .single();
  if (invError || !invoice) return { error: "Invoice not found." };

  const { data: notes, error: notesError } = await supabase
    .from("credit_notes")
    .select("id")
    .eq("shop_id", shop.id)
    .eq("invoice_id", id)
    .limit(1);
  if (!notesError && notes && notes.length) {
    return {
      error:
        "This invoice has a credit note (sales return) against it and cannot be deleted.",
    };
  }
  if (notesError && !isMissingTableError(notesError)) {
    return { error: friendlyDbError(notesError, "Could not check credit notes for this invoice.") };
  }

  // Restore stock per line (sequential; surface the first failure and stop
  // before deleting, so stock and invoice never disagree silently).
  const restore = new Map<string, number>();
  for (const l of (invoice.items || []) as InvoiceItem[]) {
    if (l.productId) restore.set(l.productId, (restore.get(l.productId) || 0) + (l.qty || 0));
  }
  if (restore.size) {
    const { data: products, error: prodError } = await supabase
      .from("products")
      .select("id,stock")
      .eq("shop_id", shop.id)
      .in("id", [...restore.keys()]);
    if (prodError)
      return { error: friendlyDbError(prodError, "Could not restore stock for this invoice.") };
    for (const p of products || []) {
      const qty = restore.get(p.id) || 0;
      if (!qty) continue;
      const { error } = await supabase
        .from("products")
        .update({ stock: (p.stock || 0) + qty })
        .eq("id", p.id)
        .eq("shop_id", shop.id);
      if (error)
        return {
          error:
            "Stock could not be fully restored, so the invoice was not deleted. " +
            friendlyDbError(error, "Please try again."),
        };
    }
  }

  const { error } = await supabase
    .from("invoices")
    .delete()
    .eq("id", id)
    .eq("shop_id", shop.id);
  if (error) return { error: friendlyDbError(error, "Could not delete the invoice.") };

  revalidatePath("/invoices");
  revalidatePath("/products");
  revalidatePath("/dues");
  revalidatePath("/dashboard");
  return { ok: true };
}
