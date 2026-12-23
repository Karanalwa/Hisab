import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import AccessButton from "./AccessButton";

type Entry = { id: string; label: string; detail: string; blocked: boolean; protected: boolean };
export default async function Directory({ kind, term, page, owner }: { owner:boolean; kind: "shop" | "user"; term: string; page: number }) {
  const db = await createClient();
  const { data, error } = await db.rpc("hisab_directory", { kind, term, page_start: page * 25 });
  const entries = (data ?? []) as Entry[];
  const href = (n: number) => "/admin?" + new URLSearchParams({ kind, q: term, page: String(n) });
  return <section className="admin-directory card">
    <h2>Access management</h2>
    <nav aria-label="Directory"><a href="/admin?kind=shop" aria-current={kind === "shop" ? "page" : undefined}>Shops</a><a href="/admin?kind=user" aria-current={kind === "user" ? "page" : undefined}>Users</a></nav>
    <p>{kind === "shop" ? "Blocking a shop pauses workspace access for everyone in that shop." : "Blocking a user pauses workspace access for that account. Shop-level blocks still apply."}</p>
    <form className="admin-actions"><input type="hidden" name="kind" value={kind}/><input key={kind+term} className="inp" type="search" name="q" aria-label="Search directory" placeholder={kind === "shop" ? "Search shop name" : "Search email"} defaultValue={term}/><button className="btn">Search</button></form>
    {error ? <p role="alert">Directory unavailable. Check the platform admin migration.</p> :
      <div className="tbl-wrap"><table className="tbl"><thead><tr><th>{kind === "shop" ? "Shop" : "User"}</th><th>{kind === "shop" ? "State" : "Shop"}</th><th>Access</th><th>Action</th></tr></thead>
      <tbody>{entries.slice(0,25).map(row => <tr key={row.id}><td>{kind === "shop" ? <Link href={"/admin?shop="+row.id}>{row.label}</Link> : row.label}</td><td>{row.detail}</td><td>{row.blocked ? "Blocked" : "Active"}</td><td>{row.protected ? "Protected admin" : !owner ? "Read only" : <AccessButton kind={kind} id={row.id} label={row.label} blocked={row.blocked}/>}</td></tr>)}</tbody></table>{!entries.length && <p>No matches.</p>}</div>}
    <nav aria-label="Directory pages">{page > 0 && <Link href={href(page-1)}>Previous</Link>}{entries.length > 25 && <Link href={href(page+1)}>Next</Link>}</nav>
  </section>;
}
