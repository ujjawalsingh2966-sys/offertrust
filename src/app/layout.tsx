import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import "./globals.css";
export const metadata: Metadata = {
  title: "OfferTrust",
  description: "Verify recruitment offers and avoid offer-letter fraud.",
};
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Opts every page into dynamic rendering so the per-request CSP nonce from proxy.ts is applied.
  await connection();
  return (
    <html lang="en">
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:bg-white focus:p-2 focus:text-black"
        >
          Skip to main content
        </a>
        <header>
          <nav aria-label="Primary">
            <Link href="/">OfferTrust</Link>
          </nav>
        </header>
        <main id="main">{children}</main>
        <footer>
          <p>OfferTrust portal</p>
        </footer>
      </body>
    </html>
  );
}
