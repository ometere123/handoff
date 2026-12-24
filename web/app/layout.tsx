import "@fontsource-variable/fraunces";
import "@fontsource-variable/instrument-sans";
import type {Metadata, Viewport} from "next";
import type {ReactNode} from "react";
import {SiteFooter} from "@/components/SiteFooter";
import {SiteHeader} from "@/components/SiteHeader";
import "./globals.css";

// The security header carries a fresh nonce for each request, so pages cannot be prebuilt.
export const dynamic = "force-dynamic";

const description = "Launch a coin for a cause. Everyone can check the money arrived. Nobody can see who received it.";

export const metadata: Metadata = {
  metadataBase: process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? new URL(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) : new URL("http://localhost:3000"),
  title: {default: "Handoff: help without a list of names", template: "%s · Handoff"},
  description,
  openGraph: {title: "Handoff", description, type: "website"},
  twitter: {card: "summary_large_image", title: "Handoff", description},
};

export const viewport: Viewport = {themeColor: "#f3ede2"};

export default function RootLayout({children}: {children: ReactNode}) {
  return (
    <html lang="en">
      <body>
        <a href="#content" className="skip">Skip to content</a>
        <SiteHeader />
        <main id="content">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
