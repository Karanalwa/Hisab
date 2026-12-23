"use client";
import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { createCreditNote } from "@/actions/creditNotes";
import { money, todayISO } from "@/lib/gst";
import { Modal, FormError } from "@/components/ui";
import type { Invoice, InvoiceItem } from "@/lib/types";

type ReturnLine = InvoiceItem & { returnQty: number; maxQty: number };

export default function CreditNoteModal({
  invoice,
  onClose,
  onSaved,
}: {
  invoice: Invoice;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [items, setItems] = useState<ReturnLine[]>(
    (invoice.items || []).map((it) => ({ ...it, returnQty: 0, maxQty: it.qty }))
  );
  const [date, setDate] = useState(todayISO());
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // synchronous double-submit guard (state updates are async)
  const [err, setErr] = useState("");

  // Refund mirrors how the line was billed: discount first, then GST
  // (unless the bill was no-tax).
  const lineRefund = (it: ReturnLine) =>
    it.returnQty * it.price * (1 - (it.disc || 0) / 100) *
    (1 + (invoice.no_tax ? 0 : it.gst || 0) / 100);
  const total = items.reduce((s, it) => s + lineRefund(it), 0);

  function setReturnQty(idx: number, qty: number) {
    setItems((prev) =>
      prev.map((it, i) =>
        i === idx ? { ...it, returnQty: Math.max(0, Math.min(qty, it.maxQty)) } : it
      )
    );
  }

  async function submit(fd: FormData) {
    if (busyRef.current) return;
    busyRef.current = true;
    setErr("");
    const toReturn = items.filter((it) => it.returnQty > 0).map((it) => ({
      productId: it.productId,
      name: it.name,
      hsn: it.hsn,
      price: it.price,
      gst: it.gst,
      qty: it.returnQty,
      disc: it.disc || 0,
    }));
    if (!toReturn.length) { busyRef.current = false; setErr("Select at least one item to return"); return; }
    setBusy(true);
    try {
      fd.append("items", JSON.stringify(toReturn));
      await createCreditNote(fd);
      onSaved?.();
      onClose();
      router.refresh();
    } catch (e) {
      setErr((e as Error).message || "Could not record the return.");
      busyRef.current = false; setBusy(false);
    }
  }

  return (
    <Modal title="Record Sales Return" onClose={() => !busy && onClose()}>
      <p style={{ fontSize: 13.5, color: "var(--mut)", marginBottom: 16 }}>
        <b style={{ color: "var(--txt)" }}>{invoice.no}</b> — {invoice.customer_name}. Returned
        stock goes back into inventory and the amount is deducted from the customer&apos;s due.
      </p>
      <form action={submit}>
        <input type="hidden" name="invoice_id" value={invoice.id} />
        <FormError msg={err} />
        <div style={{ marginBottom: 14 }}>
          <label className="fld" htmlFor="cn-date">Date</label>
          <input className="inp" id="cn-date" name="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>

        <div style={{ maxHeight: 260, overflow: "auto", border: "1px solid var(--line)", borderRadius: 12, marginBottom: 14 }}>
          {items.map((it, idx) => (
            <div key={idx} style={{ padding: "10px 14px", borderBottom: "1px solid var(--line)", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 140 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{it.name}</div>
                <div style={{ fontSize: 11.5, color: "var(--mut)" }}>
                  {money(it.price)} · Billed {it.qty}
                  {it.disc ? ` · Disc ${it.disc}%` : ""} · GST {invoice.no_tax ? 0 : it.gst}%
                </div>
              </div>
              <label className="fld" htmlFor={`cn-qty-${idx}`} style={{ margin: 0 }}>Return qty</label>
              <input
                id={`cn-qty-${idx}`}
                type="number"
                min={0}
                max={it.maxQty}
                step="any"
                value={it.returnQty}
                onChange={(e) => setReturnQty(idx, parseFloat(e.target.value) || 0)}
                className="inp"
                style={{ width: 76, textAlign: "center", padding: "6px 8px" }}
              />
              <div style={{ width: 84, textAlign: "right", fontWeight: 700, fontSize: 13 }}>{money(lineRefund(it))}</div>
            </div>
          ))}
          {!items.length && (
            <div style={{ padding: 16, color: "var(--mut)", fontSize: 13 }}>This invoice has no items to return.</div>
          )}
        </div>

        <div className="row-2" style={{ marginBottom: 14 }}>
          <div>
            <label className="fld" htmlFor="cn-reason">Reason</label>
            <select className="inp" id="cn-reason" name="reason" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">—</option>
              <option value="Defective">Defective</option>
              <option value="Wrong item">Wrong item</option>
              <option value="Customer changed mind">Customer changed mind</option>
              <option value="Expired">Expired</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="fld" htmlFor="cn-note">Note</label>
            <input className="inp" id="cn-note" name="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional…" />
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--line)", paddingTop: 12, marginBottom: 14 }}>
          <span style={{ fontSize: 13, color: "var(--mut)", fontWeight: 600 }}>Refund amount</span>
          <span style={{ fontSize: 18, fontWeight: 800, color: "var(--brand)" }}>{money(total)}</span>
        </div>

        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-red" disabled={busy || total <= 0} aria-busy={busy}>
            {busy ? "Saving…" : "Confirm Return"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
