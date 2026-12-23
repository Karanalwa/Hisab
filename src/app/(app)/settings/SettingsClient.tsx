"use client";
import { useState, useRef } from "react";
import { isValidGSTIN } from "@/lib/validate";
import { saveSettings } from "@/actions/settings";
import { seedDemoData } from "@/actions/seed";
import { INDIAN_STATES } from "@/lib/states";
import { Toast, useToast, FormError } from "@/components/ui";
import type { Shop } from "@/lib/types";

export default function SettingsClient({ shop }: { shop: Shop }) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // synchronous double-submit guard (state updates are async)
  const [seedBusy, setSeedBusy] = useState(false);
  const [err, setErr] = useState("");
  const [seedErr, setSeedErr] = useState("");
  const [toast, showToast] = useToast();

  async function submitSettings(fd: FormData) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr("");
    try {
      const res = await saveSettings(fd);
      if (res?.error) { setErr(res.error); return; }
      showToast("Settings saved.");
    } catch (e) {
      setErr((e as Error).message || "Could not save settings.");
    } finally {
      busyRef.current = false; setBusy(false);
    }
  }

  async function submitSeed() {
    if (seedBusy) return;
    if (
      !window.confirm(
        "Load sample data? This fills an EMPTY shop with demo products, customers and invoices so you can explore. " +
          "It will be refused if your shop already has products or invoices. Continue?"
      )
    ) {
      return;
    }
    setSeedBusy(true);
    setSeedErr("");
    try {
      const res = await seedDemoData();
      if (res?.error) { setSeedErr(res.error); return; }
      showToast("Sample data loaded. Check the Dashboard!");
    } catch (e) {
      setSeedErr((e as Error).message || "Could not load sample data.");
    } finally {
      setSeedBusy(false);
    }
  }

  return (
    <>
      <form action={submitSettings} className="card" style={{ padding: 28, maxWidth: 680 }}>
        <FormError msg={err} />
        <div className="form-section">
          <h3>Shop details</h3>
        <div style={{ marginBottom: 16 }}>
          <label className="fld" htmlFor="set-name">Shop name</label>
          <input className="inp" id="set-name" name="name" defaultValue={shop.name} required autoComplete="organization" />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label className="fld" htmlFor="set-address">Address</label>
          <input className="inp" id="set-address" name="address" defaultValue={shop.address} autoComplete="street-address" />
        </div>
        <div className="row-2">
          <div style={{ marginBottom: 16 }}>
            <label className="fld" htmlFor="set-pin">PIN code</label>
            <input
              className="inp" id="set-pin" name="pin" defaultValue={shop.pin} inputMode="numeric"
              autoComplete="postal-code" pattern="[0-9]{6}" title="6-digit PIN code" placeholder="e.g. 380015"
            />
          </div>
          <div style={{ marginBottom: 16 }}>
            <label className="fld" htmlFor="set-phone">Phone</label>
            <input
              className="inp" id="set-phone" name="phone" type="tel" defaultValue={shop.phone}
              autoComplete="tel" pattern="[+0-9][0-9 \-]{6,14}"
              title="Enter a valid phone number (digits, spaces, +91…)" placeholder="e.g. 98765 43210"
            />
          </div>
        </div>
        </div>
        <div className="form-section">
          <h3>Tax &amp; payments</h3>
        <div className="row-2">
          <div style={{ marginBottom: 16 }}>
            <label className="fld" htmlFor="set-gstin">GSTIN <span className="optional">(optional if not registered)</span></label>
            <input
              className="inp" id="set-gstin" name="gstin" defaultValue={shop.gstin}

              title="15-character GSTIN, e.g. 24ABCDE1234F1Z5"
              style={{ textTransform: "uppercase" }} placeholder="24ABCDE1234F1Z5"
            />
            <p style={{ fontSize: 12, color: "var(--mut)", marginTop: 6 }}>
              {shop.gstin && !isValidGSTIN(shop.gstin) && "Your saved GSTIN needs correction before issuing tax invoices. "}First two digits are your state code and must match the state below.
            </p>
          </div>
          <div style={{ marginBottom: 16 }}>
            <label className="fld" htmlFor="set-state">State</label>
            <select className="inp" id="set-state" name="state" defaultValue={shop.state}>
              <option value="">— Select state —</option>
              {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
        <div className="row-2">
          <div style={{ marginBottom: 16 }}>
            <label className="fld" htmlFor="set-prefix">Invoice prefix</label>
            <input className="inp" id="set-prefix" name="invoice_prefix" defaultValue={shop.invoice_prefix} placeholder="INV-" />
          </div>
          <div style={{ marginBottom: 16 }}>
            <label className="fld" htmlFor="set-upi">UPI ID</label>
            <input
              className="inp" id="set-upi" name="upi_id" defaultValue={shop.upi_id}
              pattern="[A-Za-z0-9._\-]{2,}@[A-Za-z]{2,}" title="UPI ID like yourshop@okhdfcbank"
              placeholder="yourshop@okhdfcbank"
            />
            <p style={{ fontSize: 12, color: "var(--mut)", marginTop: 6 }}>
              Used to show a pay QR for the exact due amount on shared invoices.
            </p>
          </div>
        </div>
        </div>
        <div className="form-section">
          <h3>Invoice look</h3>
        <div className="row-2">
          <div style={{ marginBottom: 16 }}>
            <label className="fld" htmlFor="set-logo">
              Logo {shop.logo_url ? <span style={{ color: "var(--green)" }}>(uploaded ✓)</span> : ""}
            </label>
            <input className="inp" id="set-logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" />
          </div>
          <div style={{ marginBottom: 16 }}>
            <label className="fld" htmlFor="set-qr">
              UPI QR {shop.upi_qr_url ? <span style={{ color: "var(--green)" }}>(uploaded ✓)</span> : ""}
            </label>
            <input className="inp" id="set-qr" name="upi_qr" type="file" accept="image/png,image/jpeg,image/webp" />
          </div>
        </div>
        <div className="row-2">
          <div style={{ marginBottom: 16 }}>
            <label className="fld" htmlFor="set-signature">
              Signature {shop.signature_url ? <span style={{ color: "var(--green)" }}>(uploaded ✓)</span> : ""}
            </label>
            <input className="inp" id="set-signature" name="signature" type="file" accept="image/png,image/jpeg,image/webp" />
          </div>
          <div style={{ marginBottom: 16 }}>
            <label className="fld" htmlFor="set-terms">Terms &amp; Conditions (shown on invoice)</label>
            <input className="inp" id="set-terms" name="terms" defaultValue={shop.terms || ""} placeholder="e.g. Goods once sold will not be taken back." />
          </div>
        </div>
        </div>
        <p style={{ fontSize: 13, color: "var(--mut)", marginBottom: 18 }}>
          Next invoice number: <b style={{ color: "var(--txt)" }}>{shop.invoice_prefix}{String(shop.next_invoice_no).padStart(4, "0")}</b>
        </p>
        <button className="btn btn-primary" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? "Saving…" : "Save Settings"}
        </button>
      </form>

      <div className="card" style={{ padding: 28, maxWidth: 680, marginTop: 20 }}>
        <h3 style={{ fontWeight: 800, marginBottom: 8, fontSize: 17 }}>Sample data</h3>
        <p style={{ fontSize: 13.5, color: "var(--mut)", marginBottom: 16 }}>
          Fills an <b>empty</b> shop with demo products, customers, purchases and a few invoices
          (a mix of paid and credit) so you can explore the Dashboard, Reports, Dues and Ledgers.
          It is refused once your shop has real products or invoices, so it can never pollute
          your books.
        </p>
        <FormError msg={seedErr} />
        <button className="btn btn-green" type="button" onClick={submitSeed} disabled={seedBusy} aria-busy={seedBusy}>
          {seedBusy ? "Loading…" : "Load sample data"}
        </button>
      </div>
      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}
