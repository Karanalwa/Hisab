/** Invoice edits preserve receipts. Collections are posted separately through Dues. */
export function paymentForBill(total: number, mode: string, received: string, recorded?: number): number {
  if (recorded !== undefined) return recorded;
  if (mode === "Credit") return 0;
  if (received === "") return total;
  return Math.min(total, Math.max(0, Number(received) || 0));
}

export function validPurchaseAmount(qty: number, cost: number): boolean {
  return Number.isFinite(qty) && qty > 0 && Number.isFinite(cost) && cost >= 0;
}
