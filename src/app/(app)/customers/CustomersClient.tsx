"use client";
import { useState, useRef } from "react";
import Link from "next/link";
import { saveCustomer, deleteCustomer } from "@/actions/customers";
import { isValidGSTIN, isValidPhone } from "@/lib/validate";
import { money } from "@/lib/gst";
import { INDIAN_STATES } from "@/lib/states";
import { useHotkey, kbdHint } from "@/lib/hotkey";
import { Modal, Toast, useToast, FormError, DeleteButton } from "@/components/ui";
import Pagination from "@/components/Pagination";
import type { Customer } from "@/lib/types";

export default function CustomersClient({
  customers,
  outstanding,
  shopState,
  page,
  pageSize,
  total,
}: {
  customers: Customer[];
  outstanding: Record<string, number>;
  shopState: string;
  page: number;
  pageSize: number;
  total: number;
}) {
  const empty = { id: "", name: "", phone: "", gstin: "", state: shopState, address: "" };
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string>>(empty);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // synchronous double-submit guard (state updates are async)
  const [err, setErr] = useState("");
  const [toast, showToast] = useToast();

  function edit(c: Customer) {
    setForm({ id: c.id, name: c.name, phone: c.phone, gstin: c.gstin, state: c.state || shopState, address: c.address });
    setErr("");
    setOpen(true);
  }
  function add() { setForm(empty); setErr(""); setOpen(true); }
  useHotkey("a", add, !open);

  const filtered = customers.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()) || (c.phone || "").includes(q));

  async function submit(fd: FormData) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr("");
    try {
      const res = await saveCustomer(fd);
      if (res?.error) { setErr(res.error); return; }
      setOpen(false);
      showToast(form.id ? "Customer updated." : "Customer added.");
    } catch (e) {
      setErr((e as Error).message || "Could not save the customer.");
    } finally {
      busyRef.current = false; setBusy(false);
    }
  }

  return (
    <div className="animate-fade-in">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4, letterSpacing: -0.3 }}>Customers</h2>
          <p style={{ color: "var(--mut)", fontSize: 13.5 }}>
            {total} {total === 1 ? "customer" : "customers"}
            {q ? ` · ${filtered.length} matching on this page` : ""}
          </p>
        </div>
        <button className="btn btn-primary" onClick={add}>+ Add Customer <kbd style={kbdHint}>A</kbd></button>
      </div>

      <div className="card" style={{ padding: "18px 22px" }}>
        <label className="fld" htmlFor="customer-search">Search this page</label>
        <input id="customer-search" className="inp" placeholder="Search by name or phone…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 16, maxWidth: 340 }} />
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Name</th><th>Phone</th><th>State</th><th>GSTIN</th><th className="r">Outstanding</th><th></th></tr></thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td style={{ fontWeight: 700, color: "var(--txt)" }}>{c.name}</td>
                  <td style={{ color: "var(--mut)" }}>{c.phone}{c.phone && !isValidPhone(c.phone) && <small> (check number)</small>}</td>
                  <td style={{ color: "var(--mut)" }}>{c.state}</td>
                  <td style={{ color: "var(--mut)", fontSize: 12 }}>{c.gstin}{c.gstin && !isValidGSTIN(c.gstin) && <small> (check GSTIN)</small>}</td>
                  <td className="r" style={{ color: (outstanding[c.id] || 0) > 0 ? "var(--red)" : "var(--green)", fontWeight: 700 }}>{money(outstanding[c.id] || 0)}</td>
                  <td className="r" style={{ whiteSpace: "nowrap" }}>
                    <Link href={`/billing?customer=${c.id}`} className="btn btn-sm btn-green" style={{ textDecoration: "none" }}>Invoice</Link>{" "}
                    <Link href={`/customers/${c.id}/ledger`} className="btn btn-sm" style={{ textDecoration: "none" }}>Ledger</Link>{" "}
                    <button className="btn btn-sm" onClick={() => edit(c)}>Edit</button>{" "}
                    <DeleteButton
                      action={deleteCustomer}
                      id={c.id}
                      confirmText={`Delete customer "${c.name}"? Their past invoices will stay, but will no longer be linked to a customer. This cannot be undone.`}
                      onDone={() => showToast("Customer deleted.")}
                      onError={(m) => showToast(m, "err")}
                    />
                  </td>
                </tr>
              ))}
              {!filtered.length && (
                <tr><td colSpan={6} style={{ color: "var(--mut)", padding: "20px 12px" }}>
                  {q ? "No customers match your search on this page." : (
                    <>No customers yet.{" "}
                      <button type="button" onClick={add} style={{ background: "none", border: "none", color: "var(--brand)", fontWeight: 800, cursor: "pointer", fontSize: 13, padding: 4 }}>
                        Add your first customer →
                      </button>{" "}
                      or bill a walk-in from Billing.
                    </>
                  )}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination basePath="/customers" page={page} pageSize={pageSize} total={total} />
      </div>

      {open && (
        <Modal title={`${form.id ? "Edit" : "Add"} Customer`} onClose={() => !busy && setOpen(false)}>
          <form action={submit}>
            <input type="hidden" name="id" value={form.id} />
            <FormError msg={err} />
            <div style={{ marginBottom: 14 }}>
              <label className="fld" htmlFor="cust-name">Name</label>
              <input className="inp" id="cust-name" name="name" defaultValue={form.name} required autoFocus autoComplete="name" />
            </div>
            <div className="row-2">
              <div style={{ marginBottom: 14 }}>
                <label className="fld" htmlFor="cust-phone">Phone <span className="optional">(optional)</span></label>
                <input
                  className="inp" id="cust-phone" name="phone" type="tel" inputMode="tel"
                  autoComplete="tel" defaultValue={form.phone}
                  pattern="[+0-9][0-9 \-]{6,14}" title="Enter a valid phone number (digits, spaces, +91…)"
                  placeholder="e.g. 98765 43210"
                />
              </div>
              <div style={{ marginBottom: 14 }}>
                <label className="fld" htmlFor="cust-gstin">GSTIN (optional)</label>
                <input
                  className="inp" id="cust-gstin" name="gstin" defaultValue={form.gstin}
                  pattern="[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]"
                  title="15-character GSTIN, e.g. 24ABCDE1234F1Z5"
                  style={{ textTransform: "uppercase" }} placeholder="24ABCDE1234F1Z5"
                />
              </div>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label className="fld" htmlFor="cust-state">State</label>
              <select className="inp" id="cust-state" name="state" defaultValue={form.state}>
                <option value="">— Select state —</option>
                {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <p style={{ fontSize: 12, color: "var(--mut)", marginTop: 6 }}>
                Defaults to your shop&apos;s state. A different state means IGST on their invoices.
              </p>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label className="fld" htmlFor="cust-address">Address <span className="optional">(optional)</span></label>
              <input className="inp" id="cust-address" name="address" defaultValue={form.address} autoComplete="street-address" />
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 16, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button type="button" className="btn" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
                {busy ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      <Toast msg={toast.msg} kind={toast.kind} />
    </div>
  );
}
