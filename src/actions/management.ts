"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function manage(_: string, form: FormData) {
  const db = await createClient();
  const field = (name: string) => String(form.get(name) || "").trim();
  const target = field("target"),
    email = field("email");
  let result;
  switch (field("op")) {
    case "configure-role":
      result = await db.rpc("configure_shop_role", {target_shop:target,role_id:field("role_id")||null,title:field("title"),abilities:form.getAll("abilities").map(String),expected:Number(field("revision"))});
      break;
    case "plan":
      result = await db.rpc("set_shop_plan", {
        target,
        tier: field("tier"),
        through_date: field("until") || null,
        grace: Number(field("grace")),
      });
      break;
    case "staff":
      result = await db.rpc("assign_platform_support", {
        account_email: email,
        enabled: field("access") === "grant",
      });
      break;
    case "schedule":
      result = await db.rpc("schedule_notice", {
        body: field("body"),
        target: target || null,
        tier: field("tier") || null,
        start_time: field("start") + "T00:00:00+05:30",
        end_time: field("end") + "T00:00:00+05:30",
      });
      break;
    case "cancel":
      result = await db.rpc("cancel_notice", { target: Number(target) });
      break;
    case "invite":
      result = await db.rpc("invite_shop_member", {
        account_email: email,
        new_role: field("role"),
      });
      break;
    case "role":
      result = await db.rpc("team_role", { target, new_role: field("role") });
      break;
    case "revoke":
      result = await db.rpc("cancel_shop_invite", { account_email: email });
      break;
    case "join":
      result = await db.rpc("accept_shop_invite");
      break;
    default:
      return "Unknown action.";
  }
  if (result.error)
    return result.error.code === "42501"
      ? "Your role does not allow this action."
      : result.error.code === "P0001"
        ? result.error.message
        : "Could not save. Check the details and your permissions.";
  if (field("op") === "join" && !result.data)
    return "No active invitation for this verified email.";
  revalidatePath("/admin");
  revalidatePath("/(app)", "layout");
  return "Saved.";
}
