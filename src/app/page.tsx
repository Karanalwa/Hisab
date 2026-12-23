import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import Icon, { type IconName } from "@/components/icons";
import { getShop } from "@/lib/shop";
import "./storefront.css";
import ReceiptExplorer from "@/components/ReceiptExplorer";

export const dynamic = "force-dynamic";

const features: { icon: IconName; title: string; detail: string }[] = [
  { icon: "billing", title: "Bill at the counter", detail: "Create a GST invoice, record full or partial payment, and share a UPI QR code for the balance due." },
  { icon: "products", title: "Keep stock in step", detail: "Track purchases, sales and returns. See what needs reordering before the next sale." },
  { icon: "dues", title: "Collect outstanding dues", detail: "See each customer's invoices, payments and outstanding balance together in their ledger." },
  { icon: "register", title: "Close the drawer", detail: "Reconcile cash sales, collections, purchases and expenses at the end of the day." },
  { icon: "reports", title: "Prepare your books", detail: "Review sales and GST by date, then export a spreadsheet or print a summary for your accountant." },
  { icon: "customers", title: "Give your team the right access", detail: "Invite managers to run daily operations or viewers to read reports. Assign custom roles for sales and inventory, expenses, or the cash register." },
];

export default async function Home() {
  const shop = await getShop().catch(() => null);
  if (shop) redirect("/dashboard");

  return (
    <div className="storefront">
      <header className="store-header store-width">
        <Link className="store-brand" href="/"><Image src="/logo.svg" width={36} height={36} alt="" />Hisab</Link>
        <nav aria-label="Account"><Link href="/login">Sign in</Link><Link className="btn btn-primary" href="/signup">Create your shop</Link></nav>
      </header>
      <main>
        <section className="store-hero store-width">
          <div>
            <h1>Your shop,<br />on the books.</h1>
            <p>Bill customers, track stock and manage your shop team from a phone, tablet or computer.</p>
            <Link className="btn btn-primary" href="/signup">Create your shop</Link>
            <p className="signup-terms">By creating an account, you agree to the <Link href="/terms">Terms of Service</Link>.</p>
          </div>
          <ReceiptExplorer />
        </section>
        <section className="store-features"><div className="store-width">
          <h2>Your shop, day to day</h2>
          <div className="feature-grid">{features.map(f => <article key={f.title}><Icon name={f.icon} size={24}/><h3>{f.title}</h3><p>{f.detail}</p></article>)}</div>
        </div></section>
        <section className="store-terms store-width" aria-labelledby="terms-title">
          <h2 id="terms-title">Using Hisab</h2>
          <div>
            <p><strong>Before you share or file.</strong> Hisab calculates GST from the details you enter. Check your GSTIN, HSN codes, rates and totals. You remain responsible for filing your returns.</p>
            <p><strong>When you share an invoice.</strong> Anyone with the link can view that invoice. Send it only to the intended customer.</p>
            <p><Link href="/terms">Read the full terms</Link> and see how Hisab handles shop and customer data in the <Link href="/privacy">Privacy Policy</Link>.</p>
          </div>
        </section>
      </main>
      <footer className="store-footer store-width"><b>Hisab</b><nav aria-label="Legal"><Link href="/terms">Terms of service</Link><Link href="/privacy">Privacy policy</Link></nav></footer>
    </div>
  );
}
