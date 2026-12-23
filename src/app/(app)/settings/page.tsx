import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import SettingsClient from "./SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const permission = await (await createClient()).rpc("workspace_role");
  if (permission.data && permission.data !== "owner") return <p>Shop settings are managed by the owner.</p>;
  const shop = await getShop();
  if (!shop) return null;

  return (
    <div className="animate-fade-in">
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4, letterSpacing: -0.3 }}>Settings</h2>
        <p style={{ color: "var(--mut)", fontSize: 13.5 }}>Shop details shown on every invoice</p>
      </div>
      <SettingsClient shop={shop} />
    </div>
  );
}
