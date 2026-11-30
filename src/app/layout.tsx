import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";
export const metadata: Metadata = {
  title: { default: "OfferTrust", template: "%s | OfferTrust" },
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
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-surface focus:p-3 focus:text-text"
        >
          Skip to main content
        </a>
        {/* Header, main#main and footer come from the (public) and (app) group layouts. */}
        {children}
      </body>
    </html>
  );
}
