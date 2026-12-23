import type { Metadata } from "next";
import LegalPage, { LegalSection } from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy — Hisab",
  description: "How Hisab collects, uses and protects shop and customer data.",
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="23 December 2026">
      <p style={{ marginBottom: 22 }}>
        Hisab stores the data your shop needs to bill and keep accounts. This policy explains
        what we collect, why, and the choices you have. We do not sell your data.
      </p>

      <LegalSection heading="1. What we collect">
        <p>
          Account details (email, shop name, state), shop profile details you enter (address,
          GSTIN, phone, UPI ID, logo and signature images), and the business records you create:
          products, customers, invoices, payments, credit notes, purchases, expenses and cash
          register entries. We also keep basic technical logs needed to run and secure the
          service.
        </p>
      </LegalSection>

      <LegalSection heading="2. Why we use it">
        <p>
          To provide the service — signing you in, generating invoices and reports, showing
          dues, and syncing your shop across devices — and to keep accounts secure, prevent
          abuse, and fix problems. We do not use your customer list for advertising.
        </p>
      </LegalSection>

      <LegalSection heading="3. Your customers' data">
        <p>
          Customer names, phone numbers, GSTINs and addresses you enter belong to your shop.
          We process them only to run Hisab for you. Public invoice links show only the
          invoice details needed by the customer — not their phone, GSTIN or address, and not
          your payment history.
        </p>
      </LegalSection>

      <LegalSection heading="4. Where data lives">
        <p>
          Data is stored with our cloud database and storage providers (Supabase) and served
          through our hosting provider. Access is restricted by shop: one shop cannot read
          another shop&apos;s records. Passwords are handled by the authentication provider
          and are never stored in plain text.
        </p>
      </LegalSection>

      <LegalSection heading="5. Cookies and local storage">
        <p>
          Hisab uses essential cookies to keep you signed in, and small local preferences such
          as your theme and an in-progress bill on your device. We do not use advertising
          trackers.
        </p>
      </LegalSection>

      <LegalSection heading="6. Retention and deletion">
        <p>
          We keep your data while your account is active. You can ask us to export or delete
          your account and shop data; we will do so subject to records we must retain by law.
          Deleting an invoice or customer inside Hisab removes it from your shop&apos;s views.
        </p>
      </LegalSection>

      <LegalSection heading="7. Your rights">
        <p>
          You may ask for a copy of your data, ask us to correct it, or ask us to delete it.
          Contact us using the address below and we will respond within a reasonable time.
        </p>
      </LegalSection>

      <LegalSection heading="8. Contact">
        <p>
          Privacy questions: {/* TODO: replace placeholder support address */}
          <a href="mailto:support@hisab.example" style={{ color: "var(--brand)", fontWeight: 600 }}>
            support@hisab.example
          </a>{" "}
          (placeholder — to be replaced before launch).
        </p>
      </LegalSection>
    </LegalPage>
  );
}
