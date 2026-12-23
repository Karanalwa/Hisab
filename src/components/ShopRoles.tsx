import Form from "@/components/ManagementForm";

export type ShopRole = {id:string; name:string; permissions:string[]; revision:number};
export const permissions = [
  ["trade","Sales and inventory","Manage invoices, collections, returns, customers, products and stock."],
  ["expenses","Expenses","Add, edit and delete expense records."],
  ["register","Cash register","Record and change daily cash drawer entries."],
] as const;

export function RoleOptions({roles}:{roles:ShopRole[]}) {
  return <><option value="viewer">Viewer</option><option value="manager">Manager</option>
    {roles.map(role=><option key={role.id} value={"custom:"+role.id}>{role.name}</option>)}</>;
}
export function roleName(key:string,roles:ShopRole[]) {
  return roles.find(r=>"custom:"+r.id===key)?.name || key;
}
export function RoleEditor({shop,role}:{shop:string;role?:ShopRole}) {
  return <details><summary>{role ? "Edit "+role.name : "Create a custom role"}</summary>
    <Form op="configure-role" button={role?"Save role changes":"Create role"}>
      <input type="hidden" name="target" value={shop}/><input type="hidden" name="role_id" value={role?.id || ""}/>
      <input type="hidden" name="revision" value={role?.revision ?? 0}/>
      <label>Role name<input name="title" maxLength={60} required defaultValue={role?.name}/></label>
      <fieldset><legend>Write permissions</legend>{permissions.map(([key,label,detail])=>
        <label key={key}><span><input type="checkbox" name="abilities" value={key} defaultChecked={role?.permissions.includes(key)}/> {label}</span><small>{detail}</small></label>)}</fieldset>
    </Form></details>;
}
