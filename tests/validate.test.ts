import { test, expect } from "vitest";
import {
  GST_SLABS,
  isValidGSTIN,
  isValidPhone,
  isValidPin,
  isValidUPI,
  makeGstin,
} from "../src/lib/validate";

test("GST slabs", () => {
  expect([...GST_SLABS]).toEqual([0, 5, 12, 18, 28]);
});

test("GSTIN validation", () => {
  expect(isValidGSTIN(makeGstin("22", "AAAAA0000A"))).toBe(true);
  expect(isValidGSTIN("27AAPFU0939F1ZV")).toBe(true); // known-valid checksum example
  expect(isValidGSTIN("22AAAAA0000A1Z5")).toBe(false); // bad checksum
  expect(isValidGSTIN("INVALIDGSTIN")).toBe(false);
  expect(isValidGSTIN("BADGSTIN")).toBe(false);
  expect(isValidGSTIN("")).toBe(false);
  expect(isValidGSTIN("99AAAAA0000A1Z5")).toBe(false);
});

test("phone / PIN / UPI validation", () => {
  expect(isValidPhone("9876543210")).toBe(true);
  expect(isValidPhone("+91 98765 43210")).toBe(true);
  expect(isValidPhone("123")).toBe(false);
  expect(isValidPhone("ABC")).toBe(false);
  expect(isValidPin("492001")).toBe(true);
  expect(isValidPin("123")).toBe(false);
  expect(isValidUPI("qatest@okhdfcbank")).toBe(true);
  expect(isValidUPI("not a upi!!")).toBe(false);
});
