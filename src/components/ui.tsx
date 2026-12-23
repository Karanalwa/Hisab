"use client";
import { useEffect, useRef, useState } from "react";

/** Accessible modal: role=dialog, aria-modal, Esc to close, focuses first field. */
export function Modal({
  title,
  onClose,
  children,
  maxWidth,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: number;
}) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", onKey, true);
    const first = boxRef.current?.querySelector<HTMLElement>(
      "input:not([type=hidden]), select, textarea, button"
    );
    first?.focus();
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div onClick={onClose} className="modal-bg">
      <div
        ref={boxRef}
        onClick={(e) => e.stopPropagation()}
        className="card modal-box"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={maxWidth ? { maxWidth } : undefined}
      >
        <h3 style={{ fontWeight: 800, marginBottom: 18, fontSize: 17 }}>{title}</h3>
        {children}
      </div>
    </div>
  );
}

/** Small auto-dismissing success/error toast (local state in the caller). */
export function Toast({ msg, kind = "ok" }: { msg: string; kind?: "ok" | "err" }) {
  if (!msg) return null;
  return (
    <div
      role={kind === "err" ? "alert" : "status"}
      style={{
        position: "fixed",
        bottom: 22,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 80,
        maxWidth: "min(92vw, 480px)",
        padding: "12px 18px",
        borderRadius: 12,
        fontSize: 13.5,
        fontWeight: 700,
        color: "#fff",
        background: kind === "err" ? "#dc2626" : "#059669",
        boxShadow: "0 10px 30px rgba(15,23,42,.25)",
        textAlign: "center",
      }}
    >
      {msg}
    </div>
  );
}

/** useState-based toast helper: `const [toast, showToast] = useToast()`. */
export function useToast(): [
  { msg: string; kind: "ok" | "err" },
  (msg: string, kind?: "ok" | "err") => void
] {
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "err" }>({ msg: "", kind: "ok" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function show(msg: string, kind: "ok" | "err" = "ok") {
    setToast({ msg, kind });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast({ msg: "", kind: "ok" }), 4000);
  }
  return [toast, show];
}

export function FormError({ msg }: { msg: string }) {
  if (!msg) return null;
  return (
    <p
      role="alert"
      style={{
        background: "var(--red-soft)",
        color: "var(--red)",
        padding: "10px 14px",
        borderRadius: 10,
        fontSize: 13,
        marginBottom: 14,
        fontWeight: 600,
      }}
    >
      {msg}
    </p>
  );
}

type ActionResult = { error?: string; ok?: true } | void;

/**
 * Delete button with confirm dialog, busy-disable (double-submit guard)
 * and inline error surfacing from the action's { error } result.
 */
export function DeleteButton({
  action,
  id,
  confirmText,
  label = "Del",
  onDone,
  onError,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  id: string;
  confirmText: string;
  label?: string;
  onDone?: () => void;
  onError?: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // synchronous double-submit guard (state updates are async)
  async function onClick() {
    if (busyRef.current) return;
    busyRef.current = true;
    if (!window.confirm(confirmText)) { busyRef.current = false; return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("id", id);
      const res = await action(fd);
      if (res && res.error) {
        onError?.(res.error);
        busyRef.current = false; setBusy(false);
        return;
      }
      onDone?.();
      // Stay busy: the row is about to disappear on revalidation.
    } catch (e) {
      onError?.((e as Error).message || "Delete failed. Please try again.");
      busyRef.current = false; setBusy(false);
    }
  }
  return (
    <button className="btn btn-sm btn-red" type="button" onClick={onClick} disabled={busy} aria-busy={busy}>
      {busy ? "…" : label}
    </button>
  );
}

/** Password input with show/hide toggle, label linked via htmlFor/id. */
export function PasswordField({
  id,
  name,
  label,
  autoComplete,
  required = true,
  minLength,
  hint,
}: {
  id: string;
  name: string;
  label: string;
  autoComplete: string;
  required?: boolean;
  minLength?: number;
  hint?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div style={{ marginBottom: 14 }}>
      <label className="fld" htmlFor={id}>
        {label}
      </label>
      <div style={{ position: "relative" }}>
        <input
          className="inp"
          id={id}
          name={name}
          type={show ? "text" : "password"}
          required={required}
          minLength={minLength}
          autoComplete={autoComplete}
          style={{ paddingRight: 64 }}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "Hide password" : "Show password"}
          style={{
            position: "absolute",
            right: 6,
            top: "50%",
            transform: "translateY(-50%)",
            background: "none",
            border: "none",
            color: "var(--brand)",
            fontSize: 12.5,
            fontWeight: 700,
            cursor: "pointer",
            padding: "8px 10px",
            minHeight: 36,
          }}
        >
          {show ? "Hide" : "Show"}
        </button>
      </div>
      {hint && <p style={{ fontSize: 12, color: "var(--mut)", marginTop: 6 }}>{hint}</p>}
    </div>
  );
}
