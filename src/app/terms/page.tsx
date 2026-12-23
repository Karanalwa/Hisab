import type { Metadata } from "next";
import LegalPage, { LegalSection } from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Terms of Service — Hisab",
  description: "The terms that apply when you use Hisab POS & GST invoicing.",
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="23 December 2026">
      <p style={{ marginBottom: 22 }}>
        These terms apply when you create a Hisab account and use Hisab to run your shop&apos;s
        billing, stock, dues and reports. By creating an account you agree to them. If you do
        not agree, please do not use Hisab.
      </p>

      <LegalSection heading="1. Your account and shop data">
        <p>
          You are responsible for the accuracy of the details you enter — shop name, GSTIN,
          prices, tax rates and customer information — and for keeping your password safe.
          Activity under your account is treated as yours. Tell us promptly if you believe
          someone else is using your account.
        </p>
      </LegalSection>

      <LegalSection heading="2. Billing and tax responsibility">
        <p>
          Hisab calculates GST from the rates and details you provide. It is a tool to help you
          prepare invoices and summaries; it is not tax advice and it does not file returns for
          you. You remain responsible for verifying invoices, GST rates, HSN codes and reports
          before filing or sharing them, and for complying with applicable tax law.
        </p>
      </LegalSection>

      <LegalSection heading="3. Acceptable use">
        <p>
          Do not use Hisab to break the law, to access another shop&apos;s data, to interfere
          with the service, or to upload content you do not have the right to use. We may
          suspend accounts that put other shops or the service at risk.
        </p>
      </LegalSection>

      <LegalSection heading="4. Shared invoice links">
        <p>
          When you share a public invoice link, anyone with that link can view that invoice.
          Share links only with the intended customer. You can ask us to revoke a link if it
          was shared by mistake.
        </p>
      </LegalSection>

      <LegalSection heading="5. Availability and changes">
        <p>
          We work to keep Hisab available and your data safe, but the service is provided
          &quot;as is&quot; and may occasionally be unavailable for maintenance or reasons
          outside our control. We may improve or change features over time; material changes
          to these terms will be announced in the app or by email.
        </p>
      </LegalSection>

      <LegalSection heading="6. Liability">
        <p>
          To the extent permitted by law, we are not liable for indirect or consequential
          losses, or for losses caused by incorrect data entered into Hisab. Nothing in these
          terms limits liability that cannot be limited by law.
        </p>
      </LegalSection>

      <LegalSection heading="7. Ending your account">
        <p>
          You may stop using Hisab at any time and ask us to delete your account and shop data,
          subject to any records we must keep by law. We may close accounts that breach these
          terms.
        </p>
      </LegalSection>

      <LegalSection heading="8. Contact">
        <p>
          Questions about these terms: {/* TODO: replace placeholder support address */}
          <a href="mailto:support@hisab.example" style={{ color: "var(--brand)", fontWeight: 600 }}>
            support@hisab.example
          </a>{" "}
          (placeholder — to be replaced before launch).
        </p>
      </LegalSection>
    </LegalPage>
  );
}
