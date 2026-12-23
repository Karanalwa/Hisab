import {RoleEditor, RoleOptions, roleName, type ShopRole} from "@/components/ShopRoles";
import Link from "next/link";
import Form from "@/components/ManagementForm";
import { createClient } from "@/lib/supabase/server";

type Member = {
  member_id: string;
  email: string;
  role: string;
  last_sign_in: string | null;
};
export default async function Operations({
  shopId,
  owner,
}: {
  shopId?: string;
  owner: boolean;
}) {
  const db = await createClient();
  const [history, campaigns] = await Promise.all([
    db
      .from("hisab_access_events")
      .select("id,actor_email,kind,target,action,reason,occurred_at")
      .order("id", { ascending: false })
      .limit(100),
    db
      .from("hisab_campaigns")
      .select("*")
      .order("id", { ascending: false })
      .limit(100),
  ]);
  const staff = owner
    ? (await db.rpc("platform_staff_directory")).data || []
    : [];
  const valid = shopId && /^[0-9a-f-]{36}$/i.test(shopId);
  const shop = valid
    ? ((await db.rpc("shop_overview", { target: shopId }).maybeSingle())
        .data as {
        name: string;
        created_at: string;
        blocked: boolean;
        last_invoice: string | null;
      } | null)
    : null;
  const members: Member[] = shop
    ? (await db.rpc("shop_team", { target: shopId })).data || []
    : [];
  const roles: ShopRole[] = shop ? (await db.from("hisab_custom_roles").select("id,name,permissions,revision").eq("shop_id",shopId).order("name")).data || [] : [];
  const plan = shop
    ? (
        await db
          .from("hisab_plans")
          .select("*")
          .eq("shop_id", shopId)
          .maybeSingle()
      ).data
    : null;
  return (
    <div className="management">
      {shop && (
        <section>
          <h2>{shop.name}</h2>
          <p>
            {shop.blocked ? "Blocked" : "Active"} · Registered{" "}
            {shop.created_at.slice(0, 10)} · Last invoice{" "}
            {shop.last_invoice?.slice(0, 10) || "None"}
          </p>
          {owner && shopId && <><h3>Custom roles</h3><p>All shop members can read shop data. Choose which operations a role can write. Changes apply to everyone assigned that role.</p><RoleEditor shop={shopId}/>{roles.map(r=><RoleEditor key={r.id+":"+r.revision} role={r} shop={shopId}/>)}</>}
          <h3>Shop team</h3>
          {members.map((m) => (
            <div key={m.member_id}>
              {m.email} · {roleName(m.role,roles)} · Last sign-in{" "}
              {m.last_sign_in?.slice(0, 10) || "None"}
              {owner && m.role !== "owner" && <Form op="role" button="Assign role"><input type="hidden" name="target" value={m.member_id}/><label>Role<select name="role" defaultValue={m.role}><RoleOptions roles={roles}/></select></label></Form>}
            </div>
          ))}
          <h3>Plan and renewal</h3>
          <p>
            {plan
              ? plan.plan +
                " · Through " +
                (plan.valid_until || "no expiry") +
                " · " +
                plan.grace_days +
                " grace days"
              : "Unrestricted access"}
          </p>
          {owner && (
            <Form op="plan" button="Save plan">
              <input type="hidden" name="target" value={shopId} />
              <label>
                Plan
                <select defaultValue={plan?.plan || "standard"} name="tier">
                  <option>trial</option>
                  <option>standard</option>
                  <option>pro</option>
                </select>
              </label>
              <label>
                Valid through (India)
                <input
                  name="until"
                  type="date"
                  defaultValue={plan?.valid_until || ""}
                />
              </label>
              <label>
                Grace days
                <input
                  name="grace"
                  type="number"
                  min="0"
                  max="90"
                  defaultValue={plan?.grace_days || 0}
                  required
                />
              </label>
            </Form>
          )}
          <Link href="/admin">Close shop details</Link>
        </section>
      )}
      <section>
        <h2>Access history</h2>
        {history.error ? (
          <p>Apply the roles and plans migration to enable access history.</p>
        ) : history.data?.length ? (
          history.data.map((e) => (
            <p key={e.id}>
              <strong>
                {e.action} · {e.kind}
              </strong>{" "}
              {e.target}
              <br />
              {e.reason} · {e.actor_email} · {e.occurred_at}
            </p>
          ))
        ) : (
          <p>No access changes recorded.</p>
        )}
      </section>
      <section>
        <h2>Scheduled notices</h2>
        {owner && (
          <Form op="schedule" button="Schedule notice">
            <label>
              Audience
              <select name="tier">
                <option value="">{shop ? "This shop" : "All shops"}</option>
                {!shop &&
                  ["trial", "standard", "pro"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
              </select>
            </label>
            <input type="hidden" name="target" value={shop ? shopId : ""} />
            <label>
              Message
              <input maxLength={280} name="body" required />
            </label>
            <label>
              Starts (India)
              <input type="date" name="start" required />
            </label>
            <label>
              Expires at midnight (India)
              <input type="date" name="end" required />
            </label>
          </Form>
        )}
        {(campaigns.data || []).map((c) => (
          <div key={c.id}>
            <p>
              {c.message} · {c.plan || c.shop_id || "All shops"} · {c.starts_at}{" "}
              to {c.ends_at}
            </p>
            {owner && (
              <Form op="cancel" button="Remove notice">
                <input type="hidden" name="target" value={c.id} />
              </Form>
            )}
          </div>
        ))}
      </section>
      {owner && (
        <section>
          <h2>Platform support staff</h2>
          {staff.map((account: { email: string; role: string }) => (
            <p key={account.email}>
              {account.email} · {account.role}
            </p>
          ))}
          <p>
            Support staff can inspect directories, shop details and access
            history.
          </p>
          <Form op="staff" button="Update support access">
            <label>
              Verified account email
              <input type="email" name="email" required />
            </label>
            <label>
              Access
              <select name="access">
                <option value="grant">Grant read-only access</option>
                <option value="remove">Remove support access</option>
              </select>
            </label>
          </Form>
        </section>
      )}
    </div>
  );
}
