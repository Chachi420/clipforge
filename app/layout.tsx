import type { Metadata } from "next";
import { Fraunces } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { SiteAnalytics } from "@/components/SiteAnalytics";
import { SpeedInsights } from "@vercel/speed-insights/next";
import GlassPointer from "@/components/GlassPointer";
import { LiquidGlassFilters, refractInit } from "@/components/glass/filters";
import Ambient from "@/components/glass/Ambient";

const display = Fraunces({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-display",
});

// Satoshi (Fontshare, free for commercial use), self-hosted so first paint
// doesn't wait on a third-party CSS file plus a font CDN.
const sans = localFont({
  src: [
    { path: "./fonts/Satoshi-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Satoshi-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Satoshi-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://wondeed.com"),
  title: "Wondeed — The Pay-Per-View Clipping Marketplace",
  description:
    "Brands run pay-per-view clipping campaigns; clippers post clips and earn per verified view. Real rates up front, hard budget caps, no minimum followers to verify.",
  // No canonical here: a page that forgets its own would otherwise point search
  // engines at the home page (#115). Each public page sets its own.
  // No title/description/url here: pages without their own share card then use
  // their own title and description instead of the home page's.
  openGraph: {
    siteName: "Wondeed",
    type: "website",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Wondeed — Clip. Post. Get Paid.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/opengraph-image"],
  },
};

/**
 * Sets the theme class before first paint to avoid FOUC.
 * Order: saved preference → OS preference → light default.
 */
const themeInit = `(function(){try{var t=localStorage.getItem('cf-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}}catch(e){}})();`;

/** Marks JS availability so .reveal content never hides when JS fails. */
const jsInit = `(function(){document.documentElement.classList.add('js')})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        <script dangerouslySetInnerHTML={{ __html: jsInit }} />
        <script dangerouslySetInnerHTML={{ __html: refractInit }} />
      </head>
      <body>
        <LiquidGlassFilters />
        <Ambient />
        {children}
        <GlassPointer />
        <SiteAnalytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
