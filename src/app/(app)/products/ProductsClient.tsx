"use client";
import { useState, useRef } from "react";
import { saveProduct, deleteProduct } from "@/actions/products";
import { saveStockAdjustment } from "@/actions/stockAdjustments";
import { money } from "@/lib/gst";
import { GST_SLABS } from "@/lib/validate";
import { useHotkey, kbdHint } from "@/lib/hotkey";
import { Modal, Toast, useToast, FormError, DeleteButton } from "@/components/ui";
import Pagination from "@/components/Pagination";
import type { Product } from "@/lib/types";

const empty = { id: "", name: "", hsn: "", unit: "pcs", price: "", gst: "18", stock: "0", low: "5", cost: "" };

export default function ProductsClient({
  products,
  page,
  pageSize,
  total,
}: {
  products: Product[];
  page: number;
  pageSize: number;
  total: number;
}) {
  const [open, setOpen] = useState(false);
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjProduct, setAdjProduct] = useState<Product | null>(null);
  const [form, setForm] = useState<Record<string, string>>(empty);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // synchronous double-submit guard (state updates are async)
  const [err, setErr] = useState("");
  const [toast, showToast] = useToast();

  function edit(p: Product) {
    setForm({ id: p.id, name: p.name, hsn: p.hsn, unit: p.unit, price: String(p.price), gst: String(p.gst), stock: String(p.stock), low: String(p.low), cost: String(p.cost) });
    setErr("");
    setOpen(true);
  }
  function add() { setForm(empty); setErr(""); setOpen(true); }
  function adjust(p: Product) { setAdjProduct(p); setErr(""); setAdjOpen(true); }
  useHotkey("a", add, !open && !adjOpen);

  const filtered = products.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) || (p.hsn || "").includes(q));
  // Keep a non-slab GST value (legacy data) selectable so editing doesn't silently change it.
  const gstOptions = GST_SLABS.includes(Number(form.gst)) ? GST_SLABS : [...GST_SLABS, Number(form.gst) || 0];

  async function submitProduct(fd: FormData) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr("");
    try {
      const res = await saveProduct(fd);
      if (res?.error) { setErr(res.error); return; }
      setOpen(false);
      showToast(form.id ? "Product updated." : "Product added.");
    } catch (e) {
      setErr((e as Error).message || "Could not save the product.");
    } finally {
      busyRef.current = false; setBusy(false);
    }
  }

  async function submitAdjustment(fd: FormData) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr("");
    try {
      const res = await saveStockAdjustment(fd);
      if (res?.error) { setErr(res.error); return; }
      setAdjOpen(false);
      showToast("Stock adjusted.");
    } catch (e) {
      setErr((e as Error).message || "Could not adjust stock.");
    } finally {
      busyRef.current = false; setBusy(false);
    }
  }

  return (
    <div className="animate-fade-in">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4, letterSpacing: -0.3 }}>Products &amp; Stock</h2>
          <p style={{ color: "var(--mut)", fontSize: 13.5 }}>
            {total} {total === 1 ? "product" : "products"}
            {q ? ` · ${filtered.length} matching on this page` : ""}
          </p>
        </div>
        <button className="btn btn-primary" onClick={add}>+ Add Product <kbd style={kbdHint}>A</kbd></button>
      </div>

      <div className="card" style={{ padding: "18px 22px" }}>
        <label className="fld" htmlFor="product-search">Search this page</label>
        <input id="product-search" className="inp" placeholder="Search products…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 16, maxWidth: 340 }} />
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Name</th><th>HSN</th><th>Unit</th><th className="r">Price</th><th className="r">GST%</th><th className="r">Stock</th><th></th></tr></thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 700, color: "var(--txt)" }}>{p.name}</td>
                  <td style={{ color: "var(--mut)" }}>{p.hsn}</td>
                  <td style={{ color: "var(--mut)" }}>{p.unit}</td>
                  <td className="r" style={{ fontWeight: 600 }}>{money(p.price)}</td>
                  <td className="r" style={{ color: "var(--mut)" }}>{p.gst}%</td>
                  <td className="r" style={{ color: p.stock <= p.low ? "var(--red)" : "var(--green)", fontWeight: 700 }}>{p.stock}</td>
                  <td className="r" style={{ whiteSpace: "nowrap" }}>
                    <button className="btn btn-sm" onClick={() => edit(p)}>Edit</button>{" "}
                    <button className="btn btn-sm btn-ghost" onClick={() => adjust(p)}>Adjust</button>{" "}
                    <DeleteButton
                      action={deleteProduct}
                      id={p.id}
                      confirmText={`Delete product "${p.name}"? This cannot be undone. Past invoices keep their item details.`}
                      onDone={() => showToast("Product deleted.")}
                      onError={(m) => showToast(m, "err")}
                    />
                  </td>
                </tr>
              ))}
              {!filtered.length && (
                <tr><td colSpan={7} style={{ color: "var(--mut)", padding: "20px 12px" }}>
                  {q ? "No products match your search on this page." : (
                    <>No products yet.{" "}
                      <button type="button" onClick={add} style={{ background: "none", border: "none", color: "var(--brand)", fontWeight: 800, cursor: "pointer", fontSize: 13, padding: 4 }}>
                        Add your first product →
                      </button>
                    </>
                  )}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination basePath="/products" page={page} pageSize={pageSize} total={total} />
      </div>

      {open && (
        <Modal title={`${form.id ? "Edit" : "Add"} Product`} onClose={() => !busy && setOpen(false)}>
          <form action={submitProduct}>
            <input type="hidden" name="id" value={form.id} />
            <FormError msg={err} />
            <Field label="Name" name="name" value={form.name} req autoFocus />
            <div className="row-2">
              <Field label="HSN code (optional)" name="hsn" value={form.hsn} />
              <Field label="Unit" name="unit" value={form.unit} />
            </div>
            <div className="row-2">
              <Field label="Sale price (₹)" name="price" value={form.price} type="number" req min={0} />
              <div style={{ marginBottom: 14 }}>
                <label className="fld" htmlFor="product-gst">GST %</label>
                <select className="inp" id="product-gst" name="gst" defaultValue={form.gst}>
                  {gstOptions.map((g) => (
                    <option key={g} value={g}>{g}%</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="row-3">
              <Field label="Stock" name="stock" value={form.stock} type="number" min={0} />
              <Field label="Low at" name="low" value={form.low} type="number" min={0} />
              <Field label="Cost (₹, optional)" name="cost" value={form.cost} type="number" min={0} />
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

      {adjOpen && adjProduct && (
        <Modal title="Adjust Stock" onClose={() => !busy && setAdjOpen(false)}>
          <p style={{ fontSize: 13.5, color: "var(--mut)", marginBottom: 16 }}>
            <b style={{ color: "var(--txt)" }}>{adjProduct.name}</b> — Current stock: <b>{adjProduct.stock}</b>
          </p>
          <form action={submitAdjustment}>
            <input type="hidden" name="product_id" value={adjProduct.id} />
            <FormError msg={err} />
            <div className="row-2" style={{ marginBottom: 14 }}>
              <div>
                <label className="fld" htmlFor="adj-qty">Qty Change (+ / −)</label>
                <input className="inp" id="adj-qty" name="qty_change" type="number" step="any" autoFocus placeholder="+10 or −5" required />
              </div>
              <div>
                <label className="fld" htmlFor="adj-reason">Reason</label>
                <select className="inp" id="adj-reason" name="reason" defaultValue="other">
                  <option value="damage">Damage</option>
                  <option value="theft">Theft</option>
                  <option value="counting">Stock Counting</option>
                  <option value="expiry">Expiry</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label className="fld" htmlFor="adj-note">Note</label>
              <input className="inp" id="adj-note" name="note" placeholder="Optional details…" />
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button type="button" className="btn" onClick={() => setAdjOpen(false)} disabled={busy}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
                {busy ? "Saving…" : "Save Adjustment"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      <Toast msg={toast.msg} kind={toast.kind} />
    </div>
  );
}

function Field({ label, name, value, type = "text", req = false, autoFocus = false, min }: { label: string; name: string; value: string; type?: string; req?: boolean; autoFocus?: boolean; min?: number }) {
  const id = `product-${name}`;
  return (
    <div style={{ marginBottom: 14 }}>
      <label className="fld" htmlFor={id}>{label}</label>
      <input className="inp" id={id} name={name} type={type} defaultValue={value} required={req} step="any" min={min} autoFocus={autoFocus} />
    </div>
  );
}
