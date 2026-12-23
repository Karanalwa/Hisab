import { createClient } from "@/lib/supabase/server";
import DuesClient, { type DueInvoice } from "./DuesClient";
import DbError from "@/components/DbError";
import { invoiceDue, DUE_EPS } from "@/lib/gst";
import { fetchAll, fetchCreditNotes, creditTotalsByInvoice } from "@/lib/fetchAll";
import type { Payment } from "@/lib/types";

export const dynamic = "force-dynamic";

type InvoiceLite = {
  id: string;
  no: string;
  date: string;
  customer_name: string;
  total: number;
  paid: number;
  payments: Payment[];
};

export default async function DuesPage() {
  const supabase = await createClient();
  const [invoicesRes, creditRes] = await Promise.all([
    fetchAll<InvoiceLite>((f, t) =>
      supabase
        .from("invoices")
        .select("id,no,date,customer_name,total,paid,payments")
        .order("date", { ascending: false })
        .range(f, t)
    ),
    fetchCreditNotes(supabase),
  ]);

  const creditByInvoice = creditTotalsByInvoice(creditRes.rows);
  const due: DueInvoice[] = invoicesRes.rows
    .map((i) => ({ ...i, creditTotal: creditByInvoice.get(i.id) || 0 }))
    .filter((i) => invoiceDue(i, i.creditTotal) > DUE_EPS);

  return (
    <>
      <DbError error={invoicesRes.error} what="Invoices" />
      <DbError error={creditRes.error} what="Credit notes" />
      <DuesClient invoices={due} />
    </>
  );
}
