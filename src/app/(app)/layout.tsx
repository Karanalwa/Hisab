import { signOut } from "@/actions/auth";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import AppShell from "./AppShell";
import { getShop } from "@/lib/shop";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const shop = await getShop();
  const db = await createClient();
  if (!shop) {
    const denial = await db.rpc("workspace_denial");
    return <main className="admin-unavailable"><h1>Workspace unavailable</h1><p>{denial.data || "Contact your administrator to check your access."}</p><a href="mailto:bit.karan.alwa@gmail.com">Contact support</a><form action={signOut}><button className="btn">Sign out</button></form></main>;

  }
  const [notice, admin, roleResult, scheduled] = await Promise.all([
    db.from("hisab_workspace_notice").select("message").eq("id", 1).maybeSingle(),
    db.from("hisab_admins").select("user_id").maybeSingle(),
    db.rpc("workspace_role"), db.rpc("my_notices"),
  ]);

  const custom = roleResult.data?.startsWith("custom:") ? (await db.from("hisab_custom_roles").select("name,permissions").eq("shop_id",shop.id).eq("id",roleResult.data.slice(7)).maybeSingle()).data : null;
  return (
    <AppShell abilities={custom?.permissions} shopRole={roleResult.data ?? undefined} shop={{ name: shop.name, state: shop.state, gstin: shop.gstin }}>
      {roleResult.data === "owner" && <Link className="admin-entry" href="/team">Shop team</Link>}
      {roleResult.data && <p className="shop-role">Shop role: {custom?.name ?? roleResult.data}</p>}
      {(scheduled.data || []).map((text:string,i:number)=><aside key={i} className="workspace-notice">{text}</aside>)}
      {admin.data && <Link href="/admin" className="admin-entry">Platform administration</Link>}
      {notice.data?.message && <aside aria-label="Workspace notice" className="workspace-notice">{notice.data.message}</aside>}
      {children}
    </AppShell>
  );
}
