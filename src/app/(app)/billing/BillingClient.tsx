"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { computeBill, isInterState, money } from "@/lib/gst";
import { paymentForBill } from "@/lib/accounting";
import { GST_SLABS } from "@/lib/validate";
import { createInvoice, updateInvoice } from "@/actions/invoices";
import type { Product, Customer, InvoiceItem } from "@/lib/types";

export type EditInit = {
  id: string;
  no: string;
  customerId: string;
  walkInName: string;
  walkInPhone: string;
  items: InvoiceItem[];
  payMode: string;
  noTax: boolean;
  paid?: number;
};

type CartLine = InvoiceItem & { lineId: string };

const CART_KEY = "hisab-cart";

function uid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function toCart(items: InvoiceItem[]): CartLine[] {
  return items.map((it) => ({ ...it, lineId: it.productId || uid() }));
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export type ProductRow = Omit<Product, "shop_id">;
export type CustomerRow = Omit<Customer, "shop_id">;

export default function BillingClient({ products, customers, shopState, edit, preselectCustomerId }: { products: ProductRow[]; customers: CustomerRow[]; shopState: string; edit?: EditInit; preselectCustomerId?: string }) {
  const router = useRouter();
  const [cart, setCart] = useState<CartLine[]>(toCart(edit?.items ?? []));
  const [custId, setCustId] = useState(edit?.customerId ?? preselectCustomerId ?? "");
  const [walkName, setWalkName] = useState(edit?.walkInName ?? "");
  const [walkPhone, setWalkPhone] = useState(edit?.walkInPhone ?? "");
  const [payMode, setPayMode] = useState(edit?.payMode ?? "Cash");
  const [noTax, setNoTax] = useState(edit?.noTax ?? false);
  const [billDiscPct, setBillDiscPct] = useState("0");
  // Amount received: "" means "full total" (or 0 for Credit); typing sets a partial payment.
  const [paidInput, setPaidInput] = useState("");
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // synchronous double-submit guard (state updates are async)
  const [err, setErr] = useState("");
  const [restored, setRestored] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // custom item form
  const [showCustom, setShowCustom] = useState(false);
  const [cName, setCName] = useState("");
  const [cPrice, setCPrice] = useState<string>("");
  const [cGst, setCGst] = useState<string>("0");
  const cNameRef = useRef<HTMLInputElement>(null);

  // customer search
  const [custOpen, setCustOpen] = useState(false);
  const [custQ, setCustQ] = useState("");
  const custRef = useRef<HTMLDivElement>(null);

  const cust = customers.find((c) => c.id === custId);
  const inter = cust ? isInterState(cust.state, shopState) : false;
  const billDisc = clamp(parseFloat(billDiscPct) || 0, 0, 100);
  const bill = useMemo(
    () => computeBill(cart, inter, noTax, billDisc),
    [cart, inter, noTax, billDisc]
  );

  const stockById = useMemo(() => new Map(products.map((p) => [p.id, p.stock])), [products]);
  // In edit mode the invoice's own quantities are already deducted from stock,
  // so availability for a line is current stock + what this invoice holds.
  const editQtyById = useMemo(() => {
    const m = new Map<string, number>();
    (edit?.items || []).forEach((it) => {
      if (it.productId) m.set(it.productId, (m.get(it.productId) || 0) + (it.qty || 0));
    });
    return m;
  }, [edit]);
  const availableFor = (productId?: string) =>
    productId === undefined
      ? Infinity
      : (stockById.get(productId) ?? 0) + (editQtyById.get(productId) || 0);

  const overStock = cart.filter((l) => l.productId && l.qty > availableFor(l.productId));
  const invalidLines = cart.filter(
    (l) => !(l.qty > 0) || l.price < 0 || (l.disc || 0) < 0 || (l.disc || 0) > 100
  );

  const paidAmount = paymentForBill(bill.total, payMode, paidInput, edit ? edit.paid ?? 0 : undefined);
  const dueAfter = Math.max(0, Math.round((bill.total - paidAmount) * 100) / 100);

  const duplicateNames = useMemo(() => {
    const names = new Set<string>();
    const duplicates = new Set<string>();
    for (const product of products) {
      if (names.has(product.name)) duplicates.add(product.name);
      names.add(product.name);
    }
    return duplicates;
  }, [products]);
  const filtered = products.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) || (p.hsn || "").includes(q));
  const filteredCustomers = customers.filter((c) =>
    c.name.toLowerCase().includes(custQ.toLowerCase()) || (c.phone || "").includes(custQ)
  );

  useEffect(() => { if (hi >= filtered.length) setHi(0); }, [filtered.length, hi]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${hi}"]`)?.scrollIntoView({ block: "nearest" });
  }, [hi]);

  // Any cart/bill change clears a stale error.
  useEffect(() => { setErr(""); }, [cart, billDiscPct, payMode, custId, noTax]);

  // Restore an in-progress bill after a refresh (new bills only).
  useEffect(() => {
    if (edit) { setRestored(true); return; }
    try {
      const raw = sessionStorage.getItem(CART_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as {
          cart?: CartLine[]; custId?: string; walkName?: string; walkPhone?: string;
          payMode?: string; noTax?: boolean; billDiscPct?: string;
        };
        if (saved.cart?.length) setCart(saved.cart);
        if (saved.custId && !preselectCustomerId) setCustId(saved.custId);
        if (saved.walkName) setWalkName(saved.walkName);
        if (saved.walkPhone) setWalkPhone(saved.walkPhone);
        if (saved.payMode) setPayMode(saved.payMode);
        if (typeof saved.noTax === "boolean") setNoTax(saved.noTax);
        if (saved.billDiscPct) setBillDiscPct(saved.billDiscPct);
      }
    } catch {
      // Corrupt saved cart: start fresh.
    }
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (edit || !restored) return;
    try {
      if (cart.length) {
        sessionStorage.setItem(
          CART_KEY,
          JSON.stringify({ cart, custId, walkName, walkPhone, payMode, noTax, billDiscPct })
        );
      } else {
        sessionStorage.removeItem(CART_KEY);
      }
    } catch {
      // Storage full/blocked: billing still works, just without restore.
    }
  }, [cart, custId, walkName, walkPhone, payMode, noTax, billDiscPct, edit, restored]);

  // close customer dropdown on outside click / Esc
  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (custRef.current && !custRef.current.contains(e.target as Node)) setCustOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setCustOpen(false);
    }
    window.addEventListener("mousedown", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  function addProduct(p: ProductRow) {
    if (availableFor(p.id) <= 0) return;
    setCart((c) => {
      const ex = c.find((l) => l.productId === p.id);
      if (ex) return c.map((l) => (l.productId === p.id ? { ...l, qty: l.qty + 1 } : l));
      return [...c, { lineId: p.id, productId: p.id, name: p.name, hsn: p.hsn, price: p.price, gst: p.gst, qty: 1, disc: 0 }];
    });
  }
  function addAndReset(p: ProductRow) {
    addProduct(p);
    setQ("");
    setHi(0);
    searchRef.current?.focus();
  }
  function addCustom(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const price = parseFloat(cPrice || "0");
    const gst = parseFloat(cGst || "0");
    const name = cName.trim();
    if (!name || !(price >= 0)) { setErr("Custom item needs a name and a price of ₹0 or more."); return; }
    setCart((c) => [...c, { lineId: uid(), name, hsn: "", price, gst, qty: 1, disc: 0 }]);
    setCName("");
    setCPrice("");
    setCGst("0");
    setShowCustom(false);
    searchRef.current?.focus();
  }
  function onSearchKey(e: React.KeyboardEvent) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, filtered.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (filtered[hi]) addAndReset(filtered[hi]); }
  }
  function updateLine(lineId: string, patch: Partial<CartLine>) {
    setCart((c) => c.map((l) => (l.lineId === lineId ? { ...l, ...patch } : l)));
  }
  function removeLine(lineId: string) {
    setCart((c) => c.filter((l) => l.lineId !== lineId));
  }
  function clearBill() {
    setCart([]);
    setBillDiscPct("0");
    setPaidInput("");
    try { sessionStorage.removeItem(CART_KEY); } catch { /* ignore */ }
  }

  async function save() {
    if (busyRef.current) return;
    busyRef.current = true;
    setErr("");
    if (!cart.length) { busyRef.current = false; setErr("Cart is empty — add at least one item."); return; }
    if (invalidLines.length) {
      busyRef.current = false;
      setErr("Fix the highlighted lines: quantity must be above 0, price ₹0 or more, discount 0–100%.");
      return;
    }
    if (overStock.length) {
      setErr(
        `Not enough stock for: ${overStock.map((l) => `${l.name} (have ${availableFor(l.productId)}, billing ${l.qty})`).join(", ")}. ` +
          "Reduce the quantity or add stock first."
      );
      busyRef.current = false;
      return;
    }
    if (edit && bill.total < paidAmount) {
      busyRef.current = false;
      setErr("The invoice total cannot be less than its recorded payments.");
      return;
    }
    setBusy(true);
    try {
      const items: InvoiceItem[] = cart.map(({ lineId: _lineId, ...it }) => ({
        ...it,
        disc: clamp(it.disc || 0, 0, 100),
        price: Math.max(0, it.price),
      }));
      const args = {
        customerId: custId || null,
        walkInName: walkName,
        walkInPhone: walkPhone,
        items,
        payMode,
        noTax,
        paidAmount: edit ? undefined : paidAmount,
        billDiscPct: billDisc,
      };
      const inv = edit
        ? await updateInvoice({ id: edit.id, ...args })
        : await createInvoice(args);
      if ("error" in inv) { setErr(inv.error); busyRef.current = false; setBusy(false); return; }
      try { sessionStorage.removeItem(CART_KEY); } catch { /* ignore */ }
      router.push(`/invoices/${inv.id}/print`);
    } catch (e) {
      setErr((e as Error).message || "Could not save the invoice.");
      busyRef.current = false; setBusy(false);
    }
  }

  const saveDisabled = busy || !cart.length || overStock.length > 0 || invalidLines.length > 0;

  return (
    <div className="animate-fade-in">
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4, letterSpacing: -0.3 }}>{edit ? `Edit Invoice ${edit.no}` : "Billing"}</h2>
        <p style={{ color: "var(--mut)", fontSize: 13.5 }}>{edit ? "Update invoice details and items" : "Search products or add a custom service item"}</p>
      </div>

      <div className="grid-2 bill">
        {/* product picker */}
        <div className="card" style={{ padding: "18px 22px" }}>
          <label className="fld" htmlFor="billing-search">
            Products{filtered.length !== products.length ? ` — ${filtered.length} of ${products.length} match` : ` — ${products.length} in catalogue`}
          </label>
          <input
            ref={searchRef}
            id="billing-search"
            className="inp"
            autoFocus
            placeholder="Search products — ↑↓ to move, Enter to add"
            value={q}
            onChange={(e) => { setQ(e.target.value); setHi(0); }}
            onKeyDown={onSearchKey}
            style={{ marginBottom: 14, minHeight: 54, fontSize: 16, padding: "14px 16px" }}
            aria-label="Search products"
          />
          <div ref={listRef} role="listbox" aria-label="Products" style={{ maxHeight: 360, overflow: "auto", border: "1px solid var(--line)", borderRadius: 12, background: "var(--panel)" }}>
            {filtered.map((p, idx) => {
              const avail = availableFor(p.id);
              const out = avail <= 0;
              const active = idx === hi;
              return (
                <button
                  key={p.id}
                  type="button"
                  data-idx={idx}
                  role="option"
                  aria-selected={active}
                  aria-label={`${p.name}, ${money(p.price)}, stock ${avail}${out ? ", out of stock" : ""}`}
                  onClick={() => addAndReset(p)}
                  onMouseEnter={() => setHi(idx)}
                  disabled={out}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
                    padding: "11px 14px", border: "none", borderBottom: "1px solid var(--line)", cursor: out ? "not-allowed" : "pointer",
                    textAlign: "left", opacity: out ? 0.4 : 1, minHeight: 44,
                    background: active ? "var(--brand-soft)" : "transparent",
                    transition: "background .1s",
                  }}
                >
                  <span style={{ minWidth: 0 }}>
                    <span style={{ fontWeight: 700, fontSize: 13.5, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: out ? "var(--mut)" : "var(--txt)" }}>{p.name}</span>
                    <span style={{ fontSize: 11.5, color: avail <= p.low ? "var(--red)" : "var(--mut)", fontWeight: 500 }}>
                      {duplicateNames.has(p.name) && `ID ${p.id.slice(-8)} · `}HSN {p.hsn || "—"} · Stock {avail}{out ? " · Out of stock" : ""}
                    </span>
                  </span>
                  <span style={{ color: "var(--brand)", fontWeight: 800, fontSize: 14, whiteSpace: "nowrap" }}>{money(p.price)}</span>
                </button>
              );
            })}
            {!filtered.length && (
              <div style={{ padding: 20, color: "var(--mut)", fontSize: 13 }}>
                {products.length ? "No products match your search." : "No products yet — add products first, or use a custom item below."}
              </div>
            )}
          </div>

          <div style={{ marginTop: 14 }}>
            {!showCustom ? (
              <button type="button" className="btn" onClick={() => { setShowCustom(true); setTimeout(() => cNameRef.current?.focus(), 0); }}>+ Add custom / service item</button>
            ) : (
              <form onSubmit={addCustom} className="card" style={{ padding: 14, border: "1px dashed var(--brand)", background: "var(--brand-soft)" }}>
                <div className="row-2" style={{ marginBottom: 10 }}>
                  <div>
                    <label className="fld" htmlFor="custom-name">Item name</label>
                    <input ref={cNameRef} id="custom-name" className="inp" placeholder="Item name" value={cName} onChange={(e) => setCName(e.target.value)} required />
                  </div>
                  <div>
                    <label className="fld" htmlFor="custom-price">Price (₹)</label>
                    <input id="custom-price" className="inp" type="number" min={0} step="0.01" placeholder="Price" value={cPrice} onChange={(e) => setCPrice(e.target.value)} required />
                  </div>
                  <div>
                    <label className="fld" htmlFor="custom-gst">GST %</label>
                    <select id="custom-gst" className="inp" value={cGst} onChange={(e) => setCGst(e.target.value)}>
                      {GST_SLABS.map((g) => <option key={g} value={g}>{g}%</option>)}
                    </select>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button type="submit" className="btn btn-primary">Add item</button>
                  <button type="button" className="btn" onClick={() => setShowCustom(false)}>Cancel</button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* cart + bill */}
        <div className="card" style={{ padding: "18px 22px", display: "flex", flexDirection: "column" }}>
          <div style={{ marginBottom: 14 }} ref={custRef}>
            <label className="fld" htmlFor="billing-customer">Customer</label>
            <div style={{ position: "relative" }}>
              <button
                type="button"
                id="billing-customer"
                aria-haspopup="listbox"
                aria-expanded={custOpen}
                onClick={() => setCustOpen((o) => !o)}
                className="inp"
                style={{ textAlign: "left", display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
              >
                <span>{cust ? `${cust.name}${cust.phone ? " · " + cust.phone : ""}` : "Walk-in customer"}</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" style={{ color: "var(--mut)", transition: "transform .15s", transform: custOpen ? "rotate(180deg)" : "none" }}><polyline points="6 9 12 15 18 9"/></svg>
              </button>
              {custOpen && (
                <div className="card" role="listbox" aria-label="Customers" style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 20, padding: 8, maxHeight: 300, overflow: "auto" }}>
                  <label className="fld" htmlFor="billing-customer-search">Search by name or phone</label>
                  <input
                    id="billing-customer-search"
                    className="inp"
                    placeholder="Search customers…"
                    value={custQ}
                    onChange={(e) => setCustQ(e.target.value)}
                    style={{ marginBottom: 6, fontSize: 13 }}
                    autoFocus
                  />
                  <button
                    type="button"
                    role="option"
                    aria-selected={!custId}
                    onClick={() => { setCustId(""); setCustOpen(false); setCustQ(""); }}
                    style={{
                      width: "100%", textAlign: "left", padding: "9px 10px", borderRadius: 8, border: "none", background: !custId ? "var(--brand-soft)" : "transparent",
                      cursor: "pointer", fontSize: 13.5, fontWeight: 600, color: "var(--txt)", minHeight: 44,
                    }}
                  >
                    Walk-in customer
                  </button>
                  {filteredCustomers.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      role="option"
                      aria-selected={custId === c.id}
                      onClick={() => { setCustId(c.id); setCustOpen(false); setCustQ(""); }}
                      style={{
                        width: "100%", textAlign: "left", padding: "9px 10px", borderRadius: 8, border: "none", background: custId === c.id ? "var(--brand-soft)" : "transparent",
                        cursor: "pointer", fontSize: 13.5, color: "var(--txt)", minHeight: 44,
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>{c.name}</span>
                      {c.phone && <span style={{ color: "var(--mut)", fontSize: 12, marginLeft: 6 }}>{c.phone}</span>}
                      {c.state && <span style={{ color: "var(--mut)", fontSize: 12, marginLeft: 6 }}>· {c.state}</span>}
                    </button>
                  ))}
                  {!filteredCustomers.length && <div style={{ padding: 10, color: "var(--mut)", fontSize: 13 }}>No customers match.</div>}
                </div>
              )}
            </div>
            {cust && (
              <p style={{ fontSize: 12, color: "var(--mut)", marginTop: 6 }}>
                {inter ? "Inter-state sale — IGST applies." : "Intra-state sale — CGST + SGST apply."}
              </p>
            )}
          </div>

          {!custId && (
            <div className="row-2" style={{ marginBottom: 14 }}>
              <div>
                <label className="fld" htmlFor="walkin-name">Walk-in name (optional)</label>
                <input id="walkin-name" className="inp" placeholder="Walk-in name" value={walkName} onChange={(e) => setWalkName(e.target.value)} autoComplete="name" />
              </div>
              <div>
                <label className="fld" htmlFor="walkin-phone">Phone (optional)</label>
                <input id="walkin-phone" className="inp" type="tel" placeholder="Phone" value={walkPhone} onChange={(e) => setWalkPhone(e.target.value)} autoComplete="tel" />
              </div>
            </div>
          )}

          <div style={{ flex: 1, overflow: "auto", maxHeight: 320, marginBottom: 14 }}>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Item</th><th className="r">Qty</th><th className="r">Price</th><th className="r">Disc%</th><th className="r">Amt</th><th><span className="sr-only">Remove</span></th></tr></thead>
                <tbody>
                  {cart.map((l) => (
                    <CartRow
                      key={l.lineId}
                      line={l}
                      noTax={noTax}
                      billDisc={billDisc}
                      available={availableFor(l.productId)}
                      onPatch={(patch) => updateLine(l.lineId, patch)}
                      onRemove={() => removeLine(l.lineId)}
                    />
                  ))}
                  {!cart.length && <tr><td colSpan={6} style={{ color: "var(--mut)", padding: "16px 12px" }}>Tap a product or add a custom item.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          {overStock.length > 0 && (
            <p role="alert" style={{ background: "var(--amber-soft)", color: "var(--amber)", padding: "10px 14px", borderRadius: 10, fontSize: 13, marginBottom: 12, fontWeight: 700 }}>
              ⚠ Quantity exceeds stock for {overStock.map((l) => l.name).join(", ")}. Reduce it before saving.
            </p>
          )}

          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 12, fontSize: 13 }}>
            <Row label="Taxable" value={money(bill.taxable)} />
            {!noTax && inter && <Row label="IGST" value={money(bill.igst)} />}
            {!noTax && !inter && <><Row label="CGST" value={money(bill.cgst)} /><Row label="SGST" value={money(bill.sgst)} /></>}
            <Row label="Round off" value={money(bill.round)} />
            <Row label="Total" value={money(bill.total)} big />
            {dueAfter > 0 && payMode !== "Credit" && (
              <Row label="Due after this payment" value={money(dueAfter)} />
            )}
          </div>

          <div style={{ display: "grid", gap: 14, margin: "14px 0" }}>
            <div>
              <label className="fld" htmlFor="bill-disc">Bill discount %</label>
              <input
                id="bill-disc" className="inp" type="number" min={0} max={100} step="any"
                value={billDiscPct}
                onChange={(e) => setBillDiscPct(e.target.value)}
                onBlur={() => setBillDiscPct(String(billDisc))}
              />
            </div>
            <div>
              <span className="fld" id="pay-mode-label">How is the customer paying?</span>
              <div className="chip-group" role="radiogroup" aria-labelledby="pay-mode-label">
                {["Cash", "UPI", "Card", "Credit"].map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={payMode === m}
                    className="chip"
                    onClick={() => { setPayMode(m); if (m === "Credit") setPaidInput(""); }}
                  >
                    {m === "Credit" ? "Credit (due)" : m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="row-2" style={{ marginBottom: 14, alignItems: "end" }}>
            <div>
              <label className="fld" htmlFor="amount-received">Amount received (₹)</label>
              <input
                id="amount-received" className="inp" type="number" min={0} max={bill.total} step="any"
                value={edit ? paidAmount : payMode === "Credit" ? "0" : paidInput}
                placeholder={money(bill.total)}
                disabled={!!edit || payMode === "Credit"}
                onChange={(e) => setPaidInput(e.target.value)}
                onBlur={() => { if (paidInput !== "") setPaidInput(String(paidAmount)); }}
              />
              <p style={{ fontSize: 12, color: "var(--mut)", marginTop: 6 }}>
                {edit ? "Recorded payments are preserved. Use Dues & Payments to collect more." : payMode === "Credit"
                  ? "Full amount goes to dues."
                  : dueAfter > 0
                    ? `${money(dueAfter)} will remain as due.`
                    : "Leave blank for full payment."}
              </p>
            </div>
            <label htmlFor="no-tax" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, cursor: "pointer", userSelect: "none", minHeight: 44 }}>
              <input id="no-tax" type="checkbox" checked={noTax} onChange={(e) => setNoTax(e.target.checked)} style={{ width: 18, height: 18, accentColor: "var(--brand)" }} />
              No-tax bill
            </label>
          </div>

          {err && (
            <p role="alert" style={{ background: "var(--red-soft)", color: "var(--red)", padding: "10px 14px", borderRadius: 10, fontSize: 13, marginBottom: 12, fontWeight: 600 }}>
              {err}
            </p>
          )}
          <div className="sticky-save">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, fontSize: 14 }}>
              <span style={{ color: "var(--mut)", fontWeight: 600 }}>
                {cart.length} {cart.length === 1 ? "item" : "items"}
                {dueAfter > 0 ? ` · Due ${money(dueAfter)}` : ""}
              </span>
              <b style={{ fontSize: 20, letterSpacing: -0.3 }}>{money(bill.total)}</b>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button className="btn" onClick={() => (edit ? router.push(`/invoices/${edit.id}/print`) : clearBill())} disabled={busy}>
                {edit ? "Cancel" : "Clear"}
              </button>
              <button
                className="btn btn-primary"
                style={{ flex: 1, justifyContent: "center", minHeight: 52, fontSize: 15 }}
                onClick={save}
                disabled={saveDisabled}
                aria-busy={busy}
                title={!cart.length ? "Add an item first" : overStock.length ? "Quantity exceeds stock" : undefined}
              >
                {busy ? "Saving…" : edit ? `Update bill · ${money(bill.total)}` : `Save bill · ${money(bill.total)}`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CartRow({
  line,
  noTax,
  billDisc,
  available,
  onPatch,
  onRemove,
}: {
  line: CartLine;
  noTax: boolean;
  billDisc: number;
  available: number;
  onPatch: (patch: Partial<CartLine>) => void;
  onRemove: () => void;
}) {
  // Local string state so the field can be cleared / typed as "0.5" without
  // the line vanishing; the numeric value commits on change when parseable
  // and clamps on blur.
  const [qtyText, setQtyText] = useState(String(line.qty));
  const [priceText, setPriceText] = useState(String(line.price));
  const [discText, setDiscText] = useState(String(line.disc || 0));
  const [focused, setFocused] = useState<string | null>(null);

  useEffect(() => { if (focused !== "qty") setQtyText(String(line.qty)); }, [line.qty, focused]);
  useEffect(() => { if (focused !== "price") setPriceText(String(line.price)); }, [line.price, focused]);
  useEffect(() => { if (focused !== "disc") setDiscText(String(line.disc || 0)); }, [line.disc, focused]);

  const gross = line.qty * line.price;
  const taxable = gross * (1 - (line.disc || 0) / 100) * (1 - billDisc / 100);
  const amt = taxable * (1 + (noTax ? 0 : line.gst || 0) / 100);
  const over = line.productId !== undefined && line.qty > available;
  const isCustom = !line.productId;

  return (
    <tr style={over ? { background: "var(--amber-soft)" } : undefined}>
      <td style={{ fontWeight: 600, fontSize: 12.5 }}>
        {isCustom ? (
          <input
            className="inp" value={line.name} aria-label="Custom item name"
            onChange={(e) => onPatch({ name: e.target.value })}
            style={{ minWidth: 120, fontSize: 12.5, padding: "5px 8px" }}
          />
        ) : (
          <>
            {line.name}
            {over && (
              <div style={{ fontSize: 11, color: "var(--amber)", fontWeight: 700 }}>
                Only {available} in stock
              </div>
            )}
          </>
        )}
      </td>
      <td className="r">
        <span className="stepper">
          <button
            type="button"
            aria-label={`Reduce quantity of ${line.name}`}
            disabled={line.qty <= 1}
            onClick={() => onPatch({ qty: Math.max(1, line.qty - 1) })}
          >
            −
          </button>
        <input
          type="number" inputMode="decimal" step="any" min={0}
          aria-label={`Quantity for ${line.name}`}
          value={qtyText}
          onFocus={() => setFocused("qty")}
          onChange={(e) => {
            setQtyText(e.target.value);
            const n = parseFloat(e.target.value);
            if (!Number.isNaN(n) && n >= 0) onPatch({ qty: n });
          }}
          onBlur={() => {
            setFocused(null);
            const n = parseFloat(qtyText);
            if (Number.isNaN(n) || n <= 0) {
              // Zero/invalid on blur reverts instead of deleting the line;
              // removal is the × button's job.
              setQtyText(String(line.qty > 0 ? line.qty : 1));
              if (!(line.qty > 0)) onPatch({ qty: 1 });
            } else {
              onPatch({ qty: n });
              setQtyText(String(n));
            }
          }}
          style={{ width: 56, fontSize: 13, padding: "6px 4px" }} className="inp"
        />
          <button
            type="button"
            aria-label={`Increase quantity of ${line.name}`}
            onClick={() => onPatch({ qty: line.qty + 1 })}
          >
            +
          </button>
        </span>
      </td>
      <td className="r">
        <input
          type="number" inputMode="decimal" step="any" min={0}
          aria-label={`Price for ${line.name}`}
          value={priceText}
          onFocus={() => setFocused("price")}
          onChange={(e) => {
            setPriceText(e.target.value);
            const n = parseFloat(e.target.value);
            if (!Number.isNaN(n) && n >= 0) onPatch({ price: n });
          }}
          onBlur={() => {
            setFocused(null);
            const n = parseFloat(priceText);
            const v = Number.isNaN(n) || n < 0 ? 0 : n;
            onPatch({ price: v });
            setPriceText(String(v));
          }}
          style={{ width: 80, fontSize: 12.5, padding: "6px 8px" }} className="inp"
        />
      </td>
      <td className="r">
        <input
          type="number" inputMode="decimal" step="any" min={0} max={100}
          aria-label={`Discount percent for ${line.name}`}
          value={discText}
          onFocus={() => setFocused("disc")}
          onChange={(e) => {
            setDiscText(e.target.value);
            const n = parseFloat(e.target.value);
            if (!Number.isNaN(n)) onPatch({ disc: clamp(n, 0, 100) });
          }}
          onBlur={() => {
            setFocused(null);
            const n = parseFloat(discText);
            const v = Number.isNaN(n) ? 0 : clamp(n, 0, 100);
            onPatch({ disc: v });
            setDiscText(String(v));
          }}
          style={{ width: 64, fontSize: 12.5, padding: "6px 8px" }} className="inp"
        />
      </td>
      <td className="r" style={{ fontWeight: 700 }}>{money(amt)}</td>
      <td className="r">
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          aria-label={`Remove ${line.name} from bill`}
          title="Remove item"
          onClick={onRemove}
          style={{ color: "var(--red)", fontWeight: 800, minWidth: 36 }}
        >
          ×
        </button>
      </td>
    </tr>
  );
}

function Row({ label, value, big }: { label: string; value: string; big?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: big ? "10px 0 0" : "4px 0", fontWeight: big ? 800 : 500, fontSize: big ? 17 : 13, color: big ? "var(--txt)" : "var(--mut)" }}>
      <span>{label}</span><span style={{ color: big ? "var(--brand)" : undefined, fontWeight: big ? 800 : 600 }}>{value}</span>
    </div>
  );
}
