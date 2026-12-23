import {RoleOptions, roleName, type ShopRole} from "@/components/ShopRoles";
import Form from "@/components/ManagementForm";
import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
export default async function Team() {
  const db = await createClient(),
    shop = await getShop();
  if (!shop) return null;
  const { data: role } = await db.rpc("workspace_role");
  if (role !== "owner")
    return (
      <p>
        Your shop role is {role || "unavailable"}. The shop owner manages team
        access.
      </p>
    );
  const roles:ShopRole[]=(await db.from("hisab_custom_roles").select("id,name,permissions,revision").eq("shop_id",shop.id).order("name")).data || [];
  const [team, invites] = await Promise.all([
    db.rpc("shop_team", { target: shop.id }),
    db
      .from("hisab_team_invites")
      .select("email,role,expires_at")
      .eq("shop_id", shop.id),
  ]);
  return (
    <main className="management">
      <h1>Shop team</h1>
      <p>
        Managers handle daily operations. Viewers have read-only access. The
        owner controls settings and membership.
      </p>
      <section>
        <h2>Members</h2>
        {(team.data || []).map(
          (m: { member_id: string; email: string; role: string }) => (
            <div key={m.member_id}>
              <strong>{m.email}</strong> · {roleName(m.role,roles)}
              {m.role !== "owner" && (
                <Form op="role" button="Update role">
                  <input type="hidden" name="target" value={m.member_id} />
                  <label>
                    Shop role
                    <select name="role" defaultValue={m.role}>
                      <RoleOptions roles={roles}/>
                    </select>
                  </label>
                </Form>
              )}
            </div>
          ),
        )}
      </section>
      <section>
        <h2>Invite a teammate</h2>
        <p>
          Use an email that has never registered with Hisab. Share the signup
          link yourself. After verifying their email, the teammate can open Shop
          team and accept within seven days.
        </p>
        <Form op="invite" button="Create invitation">
          <label>
            Email
            <input name="email" type="email" required />
          </label>
          <label>
            Role
            <select name="role">
              <RoleOptions roles={roles}/>
            </select>
          </label>
        </Form>
        {(invites.data || []).map((i) => (
          <Form key={i.email} op="revoke" button="Cancel invitation">
            <input type="hidden" name="email" value={i.email} />
            {i.email} · {roleName(i.role,roles)}
          </Form>
        ))}
      </section>
      <section>
        <h2>Join an invited shop</h2>
        <p>
          Accepting switches this account from its new workspace to the inviting
          shop.
        </p>
        <Form op="join" button="Accept my invitation" />
      </section>
    </main>
  );
}
