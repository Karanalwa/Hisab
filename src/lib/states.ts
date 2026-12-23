export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh",
  "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka",
  "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram",
  "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
  "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman and Nicobar Islands", "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir",
  "Ladakh", "Lakshadweep", "Puducherry",
];

/** GST state codes (first two digits of a GSTIN) for every state/UT above. */
export const STATE_GST_CODES: Record<string, string> = {
  "Jammu and Kashmir": "01",
  "Himachal Pradesh": "02",
  "Punjab": "03",
  "Chandigarh": "04",
  "Uttarakhand": "05",
  "Haryana": "06",
  "Delhi": "07",
  "Rajasthan": "08",
  "Uttar Pradesh": "09",
  "Bihar": "10",
  "Sikkim": "11",
  "Arunachal Pradesh": "12",
  "Nagaland": "13",
  "Manipur": "14",
  "Mizoram": "15",
  "Tripura": "16",
  "Meghalaya": "17",
  "Assam": "18",
  "West Bengal": "19",
  "Jharkhand": "20",
  "Odisha": "21",
  "Chhattisgarh": "22",
  "Madhya Pradesh": "23",
  "Gujarat": "24",
  "Dadra and Nagar Haveli and Daman and Diu": "26",
  "Maharashtra": "27",
  "Karnataka": "29",
  "Goa": "30",
  "Lakshadweep": "31",
  "Kerala": "32",
  "Tamil Nadu": "33",
  "Puducherry": "34",
  "Andaman and Nicobar Islands": "35",
  "Telangana": "36",
  "Andhra Pradesh": "37",
  "Ladakh": "38",
};

/** Reverse lookup: GST state code -> state name. Includes legacy codes
 *  25 (Daman and Diu, pre-merger) and 28 (Andhra Pradesh, pre-bifurcation)
 *  so old GSTINs still resolve to a current state name. */
export const GST_CODE_STATES: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(STATE_GST_CODES).map(([state, code]) => [code, state])
  ),
  "25": "Dadra and Nagar Haveli and Daman and Diu",
  "28": "Andhra Pradesh",
};

/** State name for a GSTIN's two-digit state code, or null if unknown. */
export function stateFromGstin(gstin: string): string | null {
  if (!gstin || gstin.length < 2) return null;
  return GST_CODE_STATES[gstin.trim().toUpperCase().slice(0, 2)] ?? null;
}

export function isIndianState(state: string): boolean {
  return INDIAN_STATES.includes(state);
}
