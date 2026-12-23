"use client";
import { useActionState } from "react";
import { setAccess } from "./actions";

export default function AccessButton({ kind, id, label, blocked }: { kind: string; id: string; label: string; blocked: boolean }) {
  const [message, action, pending] = useActionState(setAccess, "");
  return <form action={action} onSubmit={e => {
    if (!blocked && !window.confirm(`Block workspace access for ${label}?`)) e.preventDefault();
  }}>
    <input type="hidden" name="kind" value={kind} /><input type="hidden" name="target" value={id} />
    <input type="hidden" name="action" value={blocked ? "activate" : "block"} />
    <label>Reason<input name="reason" required maxLength={300} placeholder="Reason for change" /></label>
    <button className="btn btn-sm" disabled={pending}>{blocked ? "Activate" : "Block"}</button>
    {message && <small role="status">{message}</small>}
  </form>;
}
