import Operations from "./Operations";
import Directory from "./Directory";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import NoticeEditor from "./NoticeEditor";
import "./admin.css";

export const metadata = { title: "Platform administration — Hisab", robots: { index: false } };

export default async function AdminPage({ searchParams }: {searchParams: Promise<{kind?: string; q?: string; page?: string; shop?:string}>}) {
  const params = await searchParams;
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) notFound();
  const { data: role } = await db.from("hisab_admins").select("*").eq("user_id", user.id).maybeSingle();
  if (!role) notFound();
  const [summary, notice] = await Promise.all([
    db.rpc("hisab_admin_summary").single(),
    db.from("hisab_workspace_notice").select("message,revision").eq("id", 1).single(),
  ]);
  const totals = summary.data as { shops: number; invoices: number } | null;
  return (
    <main className="admin-page">
      <header><b>Hisab</b><Link className="btn" href="/dashboard">Shop dashboard</Link></header>
      <h1>Platform administration</h1>
      <dl className="ledger-metrics">
        <div><dt>Registered shops</dt><dd>{totals?.shops?.toLocaleString("en-IN") ?? "Unavailable"}</dd></div>
        <div><dt>Invoices across shops</dt><dd>{totals?.invoices?.toLocaleString("en-IN") ?? "Unavailable"}</dd></div>
      </dl>
      <Directory owner={role.platform_role !== "support"} kind={params.kind === "user" ? "user" : "shop"} term={(params.q || "").slice(0,200)} page={Math.min(1000000,Math.max(0,parseInt(params.page || "0",10) || 0))} />
      <Operations shopId={params.shop} owner={role.platform_role === "owner"}/>
      <section className="admin-notice card">
        <div><h2>Workspace notice</h2><p>Publish a message above every signed-in shop workspace.</p>
          <h3>Currently visible</h3><blockquote>{notice.error ? "Notice unavailable." : notice.data?.message || "No notice published."}</blockquote>
        </div>
        {role.platform_role !== "support" && notice.data && <NoticeEditor key={notice.data.revision} message={notice.data.message} revision={notice.data.revision} />}
      </section>
    </main>
  );
}
