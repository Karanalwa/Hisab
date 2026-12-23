import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import { isMissingTableError } from "@/lib/fetchAll";
import DbError from "@/components/DbError";
import type { Invoice, CreditNote } from "@/lib/types";
import { notFound } from "next/navigation";
import InvoiceDocument from "@/components/InvoiceDocument";
import PrintButton from "./PrintButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invoice — Hisab", robots: { index: false, follow: false } };

export default async function PrintInvoice({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const shop = await getShop();
  const supabase = await createClient();
  const [{ data: invData, error: invErr }, { data: cnData, error: cnErr }] = await Promise.all([
    supabase.from("invoices").select("*").eq("id", id).single(),
    supabase.from("credit_notes").select("*").eq("invoice_id", id),
  ]);
  if (!invData || !shop) notFound();
  const inv = invData as Invoice;
  const creditNotes = (cnData || []) as CreditNote[];

  return (
    <div style={{ background: "var(--bg)", minHeight: "100dvh", padding: "24px 12px" }}>
      <PrintButton invoice={inv} />
      <DbError error={invErr} what="Invoice" />
      {!isMissingTableError(cnErr) && <DbError error={cnErr} what="Credit notes" />}
      <InvoiceDocument inv={inv} shop={shop} creditNotes={creditNotes} />
    </div>
  );
}
