import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./ledger.css";
import ServiceWorkerRegister from "./ServiceWorkerRegister";

const title = "Hisab — POS & GST Invoicing for Shops";
const description =
  "Hisab is a fast, phone-friendly POS and GST invoicing app for Indian shops: billing, stock, dues, expenses, cash register and GST reports in one place.";

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined);

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title,
  description,
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Hisab", statusBarStyle: "default" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192" }], apple: "/apple-touch-icon.png" },
  openGraph: {
    title,
    description,
    type: "website",
    siteName: "Hisab",
    images: [{ url: "/icon-512.png", width: 512, height: 512, alt: "Hisab logo" }],
  },
  twitter: {
    card: "summary",
    title,
    description,
    images: ["/icon-512.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#183d50",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
