import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import InvoiceDocument, { type InvoiceShop, type InvoiceDocData } from "@/components/InvoiceDocument";
import { DUE_EPS } from "@/lib/gst";
import PublicBar from "./PublicBar";

export const dynamic = "force-dynamic";

// Shared invoice links must never be indexed.
export const metadata: Metadata = {
  title: "Invoice — Hisab",
  robots: { index: false, follow: false, nocache: true },
};

type PublicPayload = {
  invoice: InvoiceDocData & {
    // Present only pre-migration; stripped below and never displayed.
    shop_id?: string;
    paid?: number;
    payments?: unknown;
    customer_phone?: string;
    customer_gstin?: string;
    customer_address?: string;
    credit_total?: number;
    due?: number;
  };
  shop: InvoiceShop;
};

export default async function PublicInvoice({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("public_invoice", { p_id: id });
  if (error || !data) notFound();

  const payload = data as PublicPayload;
  if (!payload.invoice || !payload.shop) notFound();
  const raw = payload.invoice;
  const shop = payload.shop;

  // Handle both RPC shapes: post-migration returns due + credit_total and no
  // sensitive fields; pre-migration returns the full row. Either way, phone /
  // GSTIN / address / payments are dropped here and never rendered.
  const creditTotal = raw.credit_total || 0;
  const due =
    raw.due !== undefined && raw.due !== null
      ? Math.max(0, raw.due)
      : Math.max(0, (raw.total || 0) - (raw.paid || 0) - creditTotal);

  const inv: InvoiceDocData = {
    no: raw.no,
    date: raw.date,
    customer_name: raw.customer_name,
    customer_state: raw.customer_state,
    items: raw.items || [],
    inter_state: raw.inter_state,
    no_tax: raw.no_tax,
    taxable: raw.taxable,
    cgst: raw.cgst,
    sgst: raw.sgst,
    igst: raw.igst,
    round: raw.round,
    total: raw.total,
    pay_mode: raw.pay_mode,
    credit_total: creditTotal,
    due,
    // paid deliberately omitted: payment history is private.
  };

  // UPI QR for the exact due amount when the shop has a UPI ID.
  let upiQrDataUrl: string | null = null;
  let upiPayLink: string | null = null;
  if (due > DUE_EPS && shop.upi_id) {
    upiPayLink =
      `upi://pay?pa=${encodeURIComponent(shop.upi_id)}` +
      `&pn=${encodeURIComponent(shop.name)}` +
      `&am=${due.toFixed(2)}&cu=INR` +
      `&tn=${encodeURIComponent(`Invoice ${raw.no}`)}`;
    try {
      upiQrDataUrl = await QRCode.toDataURL(upiPayLink, { width: 280, margin: 1 });
    } catch {
      // Fall back to the shop's uploaded QR image in the document.
      upiQrDataUrl = null;
    }
  }

  return (
    <div style={{ background: "var(--bg)", minHeight: "100dvh", padding: "24px 12px" }}>
      <PublicBar />
      <InvoiceDocument
        inv={inv}
        shop={shop}
        upiQrDataUrl={upiQrDataUrl}
        upiPayLink={upiPayLink}
        showCustomerDetails={false}
      />
      <div style={{ textAlign: "center", fontSize: 11, color: "var(--mut)", marginTop: 20 }}>Powered by Hisab</div>
    </div>
  );
}
