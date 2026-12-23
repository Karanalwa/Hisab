import { isValidEmail } from "@/lib/validate";

export default function SupportContact() {
  const email = process.env.HISAB_SUPPORT_EMAIL?.trim();
  return email && isValidEmail(email)
    ? <a href={`mailto:${email}`} style={{ color: "var(--brand)", fontWeight: 600 }}>{email}</a>
    : <span>Contact the operator who provided your Hisab account.</span>;
}
