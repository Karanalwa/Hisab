import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import Icon, { type IconName } from "@/components/icons";
import { getShop } from "@/lib/shop";
import "./storefront.css";

export const dynamic = "force-dynamic";

const features: { icon: IconName; title: string; detail: string }[] = [
  { icon: "billing", title: "Bill at the counter", detail: "Apply discounts, calculate GST and share an invoice with a UPI payment QR." },
  { icon: "products", title: "Keep stock in step", detail: "Track purchases, sales and returns. See what needs reordering before the next sale." },
  { icon: "dues", title: "Collect outstanding dues", detail: "Open a customer ledger, record a part-payment and check the remaining balance." },
  { icon: "register", title: "Close the drawer", detail: "Reconcile cash sales, collections, purchases and expenses at the end of the day." },
  { icon: "reports", title: "Prepare your books", detail: "Review sales and GST by date, then export a spreadsheet or print a summary for your accountant." },
  { icon: "dashboard", title: "Work from any counter", detail: "Use Hisab on a phone, tablet or computer with your shop records synced in the cloud." },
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
            <h1>From first bill<br />to closing time.</h1>
            <p>GST billing, stock and customer dues in one workspace for Indian shops.</p>
            <Link className="btn btn-primary" href="/signup">Create your free shop</Link>
          </div>
          <figure className="invoice-stage">
            <div className="sample-slip">
              <div className="slip-heading"><Icon name="invoices" size={28} /><span>Sample invoice</span></div>
              <h2>Counter sale</h2>
              <table><caption className="sr-only">Example stationery purchase</caption><thead><tr><th>Item</th><th>Qty</th><th>Amount</th></tr></thead>
                <tbody><tr><td>Notebook</td><td>2</td><td>₹100.00</td></tr><tr><td>Pen set</td><td>1</td><td>₹50.00</td></tr></tbody></table>
              <div className="slip-total"><span>Total incl. GST</span><strong>₹150.00</strong></div>
            </div>
          </figure>
        </section>
        <section className="store-features"><div className="store-width">
          <h2>Your shop, day to day</h2>
          <div className="feature-grid">{features.map(f => <article key={f.title}><Icon name={f.icon} size={24}/><h3>{f.title}</h3><p>{f.detail}</p></article>)}</div>
        </div></section>
      </main>
      <footer className="store-footer store-width"><b>Hisab</b><nav aria-label="Legal"><Link href="/terms">Terms of service</Link><Link href="/privacy">Privacy policy</Link></nav></footer>
    </div>
  );
}
