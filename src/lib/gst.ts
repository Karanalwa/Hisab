import type { InvoiceItem, Invoice } from "./types";

/** Round to 2 decimal places (paise), avoiding -0. */
export function round2(n: number): number {
  const r = Math.round((n + Number.EPSILON) * 100) / 100;
  return r === 0 ? 0 : r;
}

/**
 * GST bill calculation.
 *
 * Every line is rounded to paise first (taxable value and GST amount), and
 * the bill totals are sums of those rounded line values, so printed lines
 * always add up to the printed totals. Intra-state, CGST is half the line
 * GST rounded to paise and SGST is the remainder, so the two halves always
 * sum exactly to the line GST.
 *
 * `billDiscPct` is an optional extra discount (%) applied to each line's
 * taxable value after the per-line discount.
 */
export function computeBill(
  lines: InvoiceItem[],
  inter: boolean,
  noTax: boolean,
  billDiscPct: number = 0
) {
  let taxable = 0,
    cgst = 0,
    sgst = 0,
    igst = 0;
  const billFactor = 1 - (billDiscPct || 0) / 100;
  const out = lines.map((l) => {
    const gross = l.qty * l.price;
    const tax = round2(gross * (1 - (l.disc || 0) / 100) * billFactor);
    const rate = noTax ? 0 : l.gst || 0;
    const g = round2(tax * (rate / 100));
    taxable += tax;
    if (inter) {
      igst += g;
    } else {
      const half = round2(g / 2);
      cgst += half;
      sgst += round2(g - half);
    }
    return { ...l, taxable: tax, gstAmt: g, amount: round2(tax + g) };
  });
  taxable = round2(taxable);
  cgst = round2(cgst);
  sgst = round2(sgst);
  igst = round2(igst);
  const pre = round2(taxable + cgst + sgst + igst);
  const total = Math.round(pre);
  return { lines: out, taxable, cgst, sgst, igst, round: round2(total - pre), total };
}

export function isInterState(custState: string, shopState: string) {
  if (!custState || !shopState) return false;
  return custState !== shopState;
}

/** Single epsilon for "is anything still due?" checks across the app. */
export const DUE_EPS = 0.01;

/**
 * Amount still due on an invoice, after payments and credit notes.
 * Pass the sum of credit-note totals for the invoice as `creditTotal`.
 */
export function invoiceDue(
  i: Pick<Invoice, "total" | "paid">,
  creditTotal: number = 0
) {
  return round2((i.total || 0) - (creditTotal || 0) - (i.paid || 0));
}

export function invoiceStatus(
  i: Pick<Invoice, "total" | "paid">,
  creditTotal: number = 0
) {
  const d = invoiceDue(i, creditTotal);
  if (d <= DUE_EPS) return "Paid";
  if ((i.paid || 0) > DUE_EPS) return "Partial";
  return "Unpaid";
}

/**
 * Indian-format number to words.
 *
 * Whole rupees return just the words ("Two Hundred Sixty Five") so callers
 * can append "Rupees Only". With paise, the full phrase is returned
 * ("Two Hundred Sixty Five Rupees and Fifty Paise") and callers should NOT
 * append "Rupees Only". Negatives are prefixed with "Minus".
 * Crore part recurses, so values >= 1000 crore still work.
 */
export function numWords(n: number): string {
  if (!Number.isFinite(n)) return "Zero";
  const sign = n < 0 ? "Minus " : "";
  const abs = Math.abs(n);
  const rupees = Math.floor(abs);
  const paise = Math.round((abs - rupees) * 100);
  // paise can round up to 100 (e.g. 1.999) — carry into rupees.
  const r = paise === 100 ? rupees + 1 : rupees;
  const p = paise === 100 ? 0 : paise;
  if (p === 0) return sign + intWords(r);
  return `${sign}${intWords(r)} Rupees and ${intWords(p)} Paise`;
}

function intWords(n: number): string {
  n = Math.floor(n);
  if (n === 0) return "Zero";
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (x: number) => (x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? " " + a[x % 10] : ""));
  const three = (x: number) =>
    (x > 99 ? a[Math.floor(x / 100)] + " Hundred" + (x % 100 ? " " : "") : "") + (x % 100 ? two(x % 100) : "");
  let s = "";
  const cr = Math.floor(n / 1e7);
  let rest = n % 1e7;
  const la = Math.floor(rest / 1e5); rest %= 1e5;
  const th = Math.floor(rest / 1e3); rest %= 1e3;
  // Recurse on the crore part so >= 1000 crore (e.g. "One Thousand Crore",
  // "One Lakh Crore") never indexes past the word tables.
  if (cr) s += intWords(cr) + " Crore ";
  if (la) s += two(la) + " Lakh ";
  if (th) s += two(th) + " Thousand ";
  if (rest) s += three(rest);
  return s.trim();
}

export const money = (n: number) => {
  const v = round2(n || 0);
  // Never render "₹-0.00" for tiny negative round-off values.
  const safe = v === 0 ? 0 : v;
  return (
    "₹" +
    safe.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
};

export const fmtDate = (d: string) => {
  if (!d || typeof d !== "string") return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  if (!m) return "";
  const [, y, mo, day] = m;
  const monthIdx = parseInt(mo, 10) - 1;
  const dayNum = parseInt(day, 10);
  if (monthIdx < 0 || monthIdx > 11 || dayNum < 1 || dayNum > 31) return "";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${day} ${months[monthIdx]} ${y}`;
};

/** Calendar date (YYYY-MM-DD) in Asia/Kolkata for a given instant. */
export function istDateISO(date: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Today's date in India (Asia/Kolkata), not UTC — invoices made between
 *  midnight and 05:30 IST must not be dated yesterday. */
export const todayISO = () => istDateISO(new Date());
export const todayIST = todayISO;

/** Add (or subtract) whole days to a YYYY-MM-DD date, returning YYYY-MM-DD. */
export function addDaysISO(iso: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!m) return iso;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + days));
  return d.toISOString().slice(0, 10);
}
