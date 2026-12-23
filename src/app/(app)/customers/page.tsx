import { createClient } from "@/lib/supabase/server";
import CustomersClient from "./CustomersClient";
import DbError from "@/components/DbError";
import { getShop } from "@/lib/shop";
import { invoiceDue, DUE_EPS } from "@/lib/gst";
import { fetchAll, fetchCreditNotes, creditTotalsByInvoice } from "@/lib/fetchAll";
import type { Customer } from "@/lib/types";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

type InvoiceLite = { id: string; customer_id: string | null; total: number; paid: number };

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);
  const from = (page - 1) * PAGE_SIZE;

  const shop = await getShop();
  const supabase = await createClient();

  const [{ data: cust, error: custErr, count }, invoicesRes, creditRes] = await Promise.all([
    supabase
      .from("customers")
      .select("id,name,phone,gstin,state,address", { count: "exact" })
      .order("name")
      .range(from, from + PAGE_SIZE - 1),
    // Outstanding needs every invoice (range-loop past the 1000-row cap), narrow columns only.
    fetchAll<InvoiceLite>((f, t) =>
      supabase
        .from("invoices")
        .select("id,customer_id,total,paid")
        .order("date", { ascending: false })
        .range(f, t)
    ),
    fetchCreditNotes(supabase),
  ]);

  const creditByInvoice = creditTotalsByInvoice(creditRes.rows);
  const outstanding: Record<string, number> = {};
  for (const i of invoicesRes.rows) {
    if (!i.customer_id) continue;
    const due = invoiceDue(i, creditByInvoice.get(i.id) || 0);
    if (due > DUE_EPS) outstanding[i.customer_id] = (outstanding[i.customer_id] || 0) + due;
  }

  return (
    <>
      <DbError error={custErr} what="Customers" />
      <DbError error={invoicesRes.error} what="Invoices" />
      <CustomersClient
        customers={(cust || []) as Customer[]}
        outstanding={outstanding}
        shopState={shop?.state || ""}
        page={page}
        pageSize={PAGE_SIZE}
        total={count ?? (cust || []).length}
      />
    </>
  );
}
