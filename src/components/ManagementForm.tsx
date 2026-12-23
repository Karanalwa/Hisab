"use client";
import { useActionState, type ReactNode } from "react";
import { manage } from "@/actions/management";
export default function ManagementForm({
  op,
  button,
  children,
}: {
  op: string;
  button: string;
  children?: ReactNode;
}) {
  const [status, action, pending] = useActionState(manage, "");
  return (
    <form action={action} className="management-form">
      <input type="hidden" name="op" value={op} />
      {children}
      <button className="btn" disabled={pending}>
        {button}
      </button>
      <span role="status">{status}</span>
    </form>
  );
}
