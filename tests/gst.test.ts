import { test, expect } from "vitest";
import {
  computeBill,
  invoiceDue,
  invoiceStatus,
  numWords,
  money,
  todayISO,
  addDaysISO,
} from "../src/lib/gst";

import type { InvoiceItem } from "../src/lib/types";

const line = (over: Partial<InvoiceItem> = {}): InvoiceItem => ({
  name: "Item",
  hsn: "1234",
  price: 100,
  gst: 18,
  qty: 1,
  disc: 0,
  ...over,
});

test("intra-state bill matches QA hand calculation (265)", () => {
  const bill = computeBill(
    [
      line({ name: "QAWidget", price: 100, gst: 18, qty: 2, disc: 10 }),
      line({ name: "QAGadget", price: 50, gst: 5, qty: 1 }),
    ],
    false,
    false
  );
  expect(bill.taxable).toBe(230);
  expect(bill.cgst).toBe(17.45);
  expect(bill.sgst).toBe(17.45);
  expect(bill.igst).toBe(0);
  expect(bill.total).toBe(265);
  expect(bill.round).toBe(0.1);
});

test("inter-state bill uses IGST (118)", () => {
  const bill = computeBill([line()], true, false);
  expect(bill.igst).toBe(18);
  expect(bill.cgst + bill.sgst).toBe(0);
  expect(bill.total).toBe(118);
});

test("no-tax bill charges no GST", () => {
  const bill = computeBill([line({ price: 50, gst: 5 })], false, true);
  expect(bill.cgst + bill.sgst + bill.igst).toBe(0);
  expect(bill.total).toBe(50);
});

test("per-line rounding: lines sum to totals, CGST+SGST = GST", () => {
  const bill = computeBill(
    [line({ price: 33.33, qty: 3, gst: 18 }), line({ price: 10.01, qty: 7, gst: 5 })],
    false,
    false
  );
  const sumTaxable = bill.lines.reduce((s, l) => s + l.taxable, 0);
  const sumGst = bill.lines.reduce((s, l) => s + l.gstAmt, 0);
  expect(Math.abs(sumTaxable - bill.taxable) < 0.001).toBe(true);
  expect(Math.abs(sumGst - (bill.cgst + bill.sgst)) < 0.001).toBe(true);
  for (const l of bill.lines) {
    expect(Math.round(l.taxable * 100) / 100).toBe(l.taxable);
    expect(Math.round(l.amount * 100) / 100).toBe(l.amount);
  }
});

test("bill-level discount applies before tax", () => {
  const bill = computeBill([line({ price: 200 })], false, false, 10);
  expect(bill.taxable).toBe(180);
  expect(bill.total).toBe(Math.round(180 * 1.18));
});

test("invoiceDue/Status honour credit notes and single threshold", () => {
  expect(invoiceDue({ total: 118, paid: 0 }, 118)).toBe(0);
  expect(invoiceStatus({ total: 118, paid: 0 }, 118)).toBe("Paid");
  expect(invoiceDue({ total: 100, paid: 40 })).toBe(60);
  expect(invoiceStatus({ total: 100, paid: 40 })).toBe("Partial");
  expect(invoiceStatus({ total: 100, paid: 0 })).toBe("Unpaid");
  expect(invoiceStatus({ total: 100, paid: 99.995 })).toBe("Paid");
});

test("numWords: whole, paise, negative, large", () => {
  expect(numWords(265)).toBe("Two Hundred Sixty Five");
  expect(numWords(265.5)).toMatch(/Two Hundred Sixty Five Rupees and Fifty Paise/);
  expect(numWords(-40)).toMatch(/Minus Forty/);
  expect(numWords(0)).toBe("Zero");
  expect(numWords(123456789012)).not.toMatch(/undefined/);
  expect(numWords(100000)).toMatch(/One Lakh/);
  expect(numWords(10000000)).toMatch(/One Crore/);
});

test("money: Indian format, no negative zero", () => {
  expect(money(123456.5)).toBe("₹1,23,456.50");
  expect(money(-0.001)).toBe("₹0.00");
  expect(money(0)).toBe("₹0.00");
});

test("todayISO is Asia/Kolkata date; addDaysISO crosses months", () => {
  const ist = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  expect(todayISO()).toBe(ist);
  expect(addDaysISO("2026-12-31", 1)).toBe("2027-01-01");
  expect(addDaysISO("2026-03-01", -1)).toBe("2026-02-28");
});
