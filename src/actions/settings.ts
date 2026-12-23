"use server";

import { createClient } from "@/lib/supabase/server";
import { getShop } from "@/lib/shop";
import { revalidatePath } from "next/cache";
import {
  settingsInput,
  friendlyDbError,
  normalizeGstin,
  normalizePhone,
  type ActionResult,
} from "@/lib/validate";

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
/** Allowed image types -> file extension. SVG/HTML are deliberately excluded
 *  (script-bearing formats in a public bucket). */
const ALLOWED_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** Storage path inside the shop-assets bucket from a public URL, or null. */
function storagePathFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const marker = "/shop-assets/";
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const path = decodeURIComponent(url.slice(idx + marker.length).split("?")[0]);
  return path || null;
}

export async function saveSettings(formData: FormData): Promise<ActionResult> {
  const shop = await getShop();
  if (!shop) return { error: "Not authorized. Please sign in again." };
  const supabase = await createClient();

  const phoneRaw = String(formData.get("phone") || "").trim();
  const update: Record<string, unknown> = {
    name: String(formData.get("name") || "").trim(),
    address: String(formData.get("address") || "").trim(),
    pin: String(formData.get("pin") || "").trim(),
    gstin: normalizeGstin(String(formData.get("gstin") || "")),
    state: String(formData.get("state") || "").trim(),
    phone: phoneRaw ? normalizePhone(phoneRaw) : "",
    invoice_prefix: String(formData.get("invoice_prefix") || "INV-").trim() || "INV-",
    upi_id: String(formData.get("upi_id") || "").trim(),
    terms: String(formData.get("terms") || ""),
  };

  const invalid = settingsInput({
    name: update.name as string,
    address: update.address as string,
    pin: update.pin as string,
    // Allow unrelated updates when a legacy GSTIN and its state are untouched.
    gstin: update.gstin === normalizeGstin(shop.gstin || "") && update.state === shop.state ? "" : update.gstin as string,
    state: update.state as string,
    phone: phoneRaw,
    invoice_prefix: update.invoice_prefix as string,
    upi_id: update.upi_id as string,
  });
  if (invalid) return { error: invalid };

  if (update.gstin === normalizeGstin(shop.gstin || "") && update.state === shop.state) delete update.gstin;

  // Optional file uploads -> Supabase Storage (public bucket "shop-assets").
  // Folder is the shop id; storage policies enforce that too.
  const uploads: { file: File | null; key: string; column: string; label: string; oldUrl: string | null }[] = [
    { file: formData.get("logo") as File | null, key: "logo", column: "logo_url", label: "Logo", oldUrl: shop.logo_url },
    { file: formData.get("upi_qr") as File | null, key: "qr", column: "upi_qr_url", label: "UPI QR", oldUrl: shop.upi_qr_url },
    { file: formData.get("signature") as File | null, key: "signature", column: "signature_url", label: "Signature", oldUrl: shop.signature_url },
  ];

  const replacedOldPaths: string[] = [];
  for (const u of uploads) {
    if (!u.file || u.file.size === 0) continue;
    const ext = ALLOWED_TYPES[u.file.type];
    if (!ext)
      return { error: `${u.label} must be a PNG, JPG or WebP image.` };
    if (u.file.size > MAX_UPLOAD_BYTES)
      return { error: `${u.label} is too large (max 2 MB).` };
    const path = `${shop.id}/${u.key}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from("shop-assets")
      .upload(path, u.file, { upsert: true, contentType: u.file.type });
    if (error)
      return { error: `Could not upload the ${u.label.toLowerCase()}. ${friendlyDbError(error, "Please try again.")}` };
    const { data } = supabase.storage.from("shop-assets").getPublicUrl(path);
    update[u.column] = data.publicUrl;
    const oldPath = storagePathFromUrl(u.oldUrl);
    if (oldPath && oldPath !== path) replacedOldPaths.push(oldPath);
  }

  let { error } = await supabase.from("shops").update(update).eq("id", shop.id);
  if (error && /column|schema cache/i.test(error.message)) {
    // Pre-migration DB may lack terms / signature_url — retry without them
    // rather than failing the whole settings save.
    const { terms: _terms, signature_url: _sig, ...rest } = update;
    ({ error } = await supabase.from("shops").update(rest).eq("id", shop.id));
  }
  if (error) return { error: friendlyDbError(error, "Could not save settings.") };

  // Best-effort cleanup of replaced files so the bucket doesn't accumulate.
  if (replacedOldPaths.length) {
    await supabase.storage.from("shop-assets").remove(replacedOldPaths).catch(() => null);
  }

  revalidatePath("/settings");
  revalidatePath("/dashboard");
  return { ok: true };
}
