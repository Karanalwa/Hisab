"use client";
import { useRef, useState } from "react";
import { saveStockIn } from "@/actions/purchases";
import { todayISO } from "@/lib/gst";
import { useHotkey, kbdHint } from "@/lib/hotkey";
import { Toast, useToast, FormError } from "@/components/ui";
import type { Product } from "@/lib/types";

export default function StockInForm({ products }: { products: Omit<Product, "shop_id">[] }) {
  const ref = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // synchronous double-submit guard (state updates are async)
  const [err, setErr] = useState("");
  const [toast, showToast] = useToast();
  useHotkey("a", () => ref.current?.querySelector<HTMLSelectElement>("select")?.focus());

  async function submit(fd: FormData) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr("");
    try {
      const res = await saveStockIn(fd);
      if (res?.error) { setErr(res.error); return; }
      ref.current?.reset();
      showToast("Stock added.");
    } catch (e) {
      setErr((e as Error).message || "Could not record the purchase.");
    } finally {
      busyRef.current = false; setBusy(false);
    }
  }

  return (
    <>
      <form ref={ref} action={submit}>
        <FormError msg={err} />
        <div className="row-3">
          <div>
            <label className="fld" htmlFor="stockin-product">Product</label>
            <select className="inp" id="stockin-product" name="product_id" required defaultValue="">
              <option value="" disabled>Select product…</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.id.slice(-8)} (stock {p.stock})</option>)}
            </select>
          </div>
          <div>
            <label className="fld" htmlFor="stockin-qty">Quantity</label>
            <input className="inp" id="stockin-qty" name="qty" type="number" step="any" min={0.01} required />
          </div>
          <div>
            <label className="fld" htmlFor="stockin-cost">Cost / unit (₹)</label>
            <input className="inp" id="stockin-cost" name="cost" type="number" step="any" min={0} />
          </div>
        </div>
        <div className="row-3" style={{ marginTop: 14 }}>
          <div>
            <label className="fld" htmlFor="stockin-date">Date</label>
            <input className="inp" id="stockin-date" name="date" type="date" defaultValue={todayISO()} style={{ maxWidth: "100%" }} />
          </div>
          <div>
            <label className="fld" htmlFor="stockin-supplier">Supplier</label>
            <input className="inp" id="stockin-supplier" name="supplier" autoComplete="organization" />
          </div>
          <div>
            <label className="fld" htmlFor="stockin-note">Note</label>
            <input className="inp" id="stockin-note" name="note" />
          </div>
        </div>
        <button className="btn btn-green" type="submit" style={{ marginTop: 16 }} disabled={busy} aria-busy={busy}>
          {busy ? "Saving…" : <>Add Stock <kbd style={kbdHint}>A</kbd></>}
        </button>
      </form>
      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}
