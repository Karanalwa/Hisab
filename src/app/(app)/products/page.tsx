import { createClient } from "@/lib/supabase/server";
import ProductsClient from "./ProductsClient";
import DbError from "@/components/DbError";
import type { Product } from "@/lib/types";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);
  const from = (page - 1) * PAGE_SIZE;

  const supabase = await createClient();
  const { data, error, count } = await supabase
    .from("products")
    .select("id,name,hsn,unit,price,gst,stock,low,cost", { count: "exact" })
    .order("name")
    .range(from, from + PAGE_SIZE - 1);

  return (
    <>
      <DbError error={error} what="Products" />
      <ProductsClient
        products={(data || []) as Product[]}
        page={page}
        pageSize={PAGE_SIZE}
        total={count ?? (data || []).length}
      />
    </>
  );
}
