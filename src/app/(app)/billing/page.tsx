import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import { fetchAll } from "@/lib/fetchAll";
import DbError from "@/components/DbError";
import BillingClient from "./BillingClient";
import type { Product, Customer } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string }>;
}) {
  const shop = await getShop();
  const supabase = await createClient();
  // Billing needs the full catalogue/customer list for instant search, so
  // fetch every row with the range loop instead of hitting the 1000-row cap.
  // (At very large catalogues this should become server-side search.)
  const [productsRes, customersRes] = await Promise.all([
    fetchAll<Omit<Product, "shop_id">>((f, t) =>
      supabase
        .from("products")
        .select("id,name,hsn,unit,price,gst,stock,low,cost")
        .order("name")
        .range(f, t)
    ),
    fetchAll<Omit<Customer, "shop_id">>((f, t) =>
      supabase
        .from("customers")
        .select("id,name,phone,gstin,state,address")
        .order("name")
        .range(f, t)
    ),
  ]);
  const sp = await searchParams;
  return (
    <>
      <DbError error={productsRes.error} what="Products" />
      <DbError error={customersRes.error} what="Customers" />
      <BillingClient
        products={productsRes.rows}
        customers={customersRes.rows}
        shopState={shop?.state || ""}
        preselectCustomerId={sp.customer}
      />
    </>
  );
}
