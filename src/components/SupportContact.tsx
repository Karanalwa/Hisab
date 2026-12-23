import { isValidEmail } from "@/lib/validate";

export default function SupportContact() {
  const configured = process.env.HISAB_SUPPORT_EMAIL?.trim();
  const email = configured && isValidEmail(configured) ? configured : "bit.karan.alwa@gmail.com";
  return <a href={`mailto:${email}`} style={{ color: "var(--brand)", fontWeight: 600 }}>{email}</a>;
}
