import { signOut } from "@/actions/auth";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import AppShell from "./AppShell";
import { getShop } from "@/lib/shop";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const shop = await getShop();
  if (!shop) return <main className="admin-unavailable"><h1>Workspace unavailable</h1><p>Contact your administrator to check your access.</p><form action={signOut}><button className="btn">Sign out</button></form></main>;

  const db = await createClient();
  const [notice, admin] = await Promise.all([
    db.from("hisab_workspace_notice").select("message").eq("id", 1).maybeSingle(),
    db.from("hisab_admins").select("user_id").maybeSingle(),
  ]);

  return (
    <AppShell shop={{ name: shop.name, state: shop.state, gstin: shop.gstin }}>
      {admin.data && <Link href="/admin" className="admin-entry">Platform administration</Link>}
      {notice.data?.message && <aside aria-label="Workspace notice" className="workspace-notice">{notice.data.message}</aside>}
      {children}
    </AppShell>
  );
}
