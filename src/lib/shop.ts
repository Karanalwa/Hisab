import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Shop } from "./types";

/**
 * Returns the signed-in user's shop, or null if not signed in / no profile yet.
 *
 * Wrapped in React `cache()` so that when both the layout and the page call it
 * during the same request, the work runs only once. Uses a single joined query
 * (profiles -> shops) instead of two sequential round-trips.
 */
export const getShop = cache(async (): Promise<Shop | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("shop:shops(*)")
    .eq("id", user.id)
    .single();

  const shop = (data as { shop: Shop | Shop[] } | null)?.shop;
  if (!shop) return null;
  return (Array.isArray(shop) ? shop[0] : shop) ?? null;
});

/**
 * Fetch every row of a query, paging past PostgREST's default 1000-row cap.
 * Supabase silently truncates un-ranged selects at 1000 rows, which made
 * dashboard/dues/reports under-report for larger shops.
 *
 * Usage:
 *   const { data, error } = await fetchAll<Invoice>((from, to) =>
 *     supabase.from("invoices").select("*").eq("shop_id", shop.id)
 *       .order("date", { ascending: false }).range(from, to)
 *   );
 *
 * The query MUST have a deterministic order, otherwise pages can overlap
 * or skip rows.
 */
export async function fetchAll<T>(
  queryFactory: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await queryFactory(from, from + pageSize - 1);
    if (error) return { data: rows, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return { data: rows, error: null };
}
