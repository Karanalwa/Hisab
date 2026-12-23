import { expect, test } from "vitest";
import { paymentForBill, validPurchaseAmount } from "../src/lib/accounting";

test("editing a ₹118 invoice to ₹236 preserves its ₹18 receipt across modes", () => {
  for (const mode of ["Cash", "Card", "UPI", "Credit"]) {
    expect(paymentForBill(236, mode, "", 18)).toBe(18);
    expect(paymentForBill(236, mode, "236", 18)).toBe(18);
    expect(paymentForBill(236, mode, "", 0)).toBe(0);
  }
});

test("new sales still support full, partial and credit payment", () => {
  expect(paymentForBill(118, "Cash", "")).toBe(118);
  expect(paymentForBill(118, "UPI", "18")).toBe(18);
  expect(paymentForBill(118, "Credit", "")).toBe(0);
});

test("a negative quantity multiplied by a negative price cannot count as cash out", () => {
  expect(validPurchaseAmount(-3, -10)).toBe(false);
  expect(validPurchaseAmount(2, -10)).toBe(false);
  expect(validPurchaseAmount(0, 10)).toBe(false);
  expect(validPurchaseAmount(2, 0)).toBe(true);
  expect(validPurchaseAmount(2, 10)).toBe(true);
});
