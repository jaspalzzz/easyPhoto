import { Fragment } from "react";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { preload } from "react-dom";
import "./globals.css";
// After globals.css on purpose: fonts.css sets the --font-* variables on
// :root, and globals.css has its own :root rule for --font-outfit that must
// not be the last word (next/font's stylesheet also came after globals.css).
import "./fonts/fonts.css";
import "./refined/drop.css";
import "./refined/footer.css";

// The two fonts every page needs for its first paint (headings and body
// text), preloaded so they arrive with the HTML instead of after the CSS.
// `new URL` gives the hashed address the bundler serves the file from.
const PRELOADED_FONTS = [
  new URL("./fonts/space-grotesk-latin.woff2", import.meta.url).pathname,
  new URL("./fonts/inter-latin.woff2", import.meta.url).pathname,
];
import { Footer } from "@/components/site/Footer";
import { Wordmark } from "@/components/site/Wordmark";
import { LogoMark } from "@/components/site/LogoMark";
import { HeaderSnow } from "@/components/site/SeasonalHeader";
import { MainNav } from "@/components/site/MainNav";
import { SITE_COUNTS } from "@/components/site/siteCounts";
import { MobileNav } from "@/components/site/MobileNav";
import { AnalyticsBeacon } from "@/components/site/AnalyticsBeacon";
import { DownloadToast } from "@/components/site/DownloadToast";
import { PwaInstallHint } from "@/components/site/PwaInstallHint";
import { CommandPalette } from "@/components/site/CommandPalette";
import { ThemeToggle } from "@/components/site/ThemeToggle";
import { AdSenseScript, AutoAdsPreview } from "@/components/site/AdSenseScript";
import { IsolationBoundary } from "@/components/site/IsolationBoundary";
import { JsonLd } from "@/components/seo/JsonLd";
import { organizationSchema, websiteSchema } from "@/lib/schema";
import {
  SITE_URL,
  SITE_NAME,
  GOOGLE_SITE_VERIFICATION,
  BING_SITE_VERIFICATION,
  ADSENSE_CLIENT,
} from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Passport, Visa & Exam Photo Maker — Free, In-Browser",
    template: `%s — ${SITE_NAME}`,
  },
  description:
    "Prepare a passport or visa photo for free, or resize photos & " +
    "signatures to selected exam-form targets. Confirm the current instructions. " +
    "100% in your browser — your photo " +
    "never leaves your device.",
  applicationName: SITE_NAME,
  // These reference files you drop into /public (see public/site.webmanifest).
  icons: {
    icon: [
      // Google Search's favicon picker only accepts icons ≥ 48×48 (a multiple
      // of 48) declared ON the page — the 192px PNG is what gets the brand
      // mark shown in search results instead of the generic globe.
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
  other: { "google-adsense-account": ADSENSE_CLIENT },
  // Rendered only when the env vars are set (see lib/site.ts) — paste your
  // Search Console / Bing codes post-deploy to verify ownership.
  ...(GOOGLE_SITE_VERIFICATION || BING_SITE_VERIFICATION
    ? {
        verification: {
          ...(GOOGLE_SITE_VERIFICATION
            ? { google: GOOGLE_SITE_VERIFICATION }
            : {}),
          ...(BING_SITE_VERIFICATION
            ? { other: { "msvalidate.01": BING_SITE_VERIFICATION } }
            : {}),
        },
      }
    : {}),
  openGraph: {
    type: "website",
    url: SITE_URL,
    title: "Passport & Visa Photo Maker — Free, Private, In-Browser",
    description:
      "Passport & visa photo preparation plus free image and PDF tools. " +
      "Everything runs in your browser — nothing is uploaded.",
    siteName: SITE_NAME,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: SITE_NAME }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Passport & Visa Photo Maker — Free, Private",
    description: "Passport & visa photo preparation + free image/PDF tools, in your browser.",
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  // Brand navy — gives easyPhoto a branded mobile browser/PWA chrome.
  themeColor: "#0C1B34",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // React writes font preloads at the top of <head>, ahead of the stylesheets.
  for (const href of PRELOADED_FONTS) {
    preload(href, { as: "font", type: "font/woff2", crossOrigin: "" });
  }

  return (
    <html
      lang="en"
      suppressHydrationWarning
    >
      <head>
        {/* Anti-FOUC: apply stored/system theme BEFORE first paint */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem('ep-theme'),d=window.matchMedia('(prefers-color-scheme:dark)').matches;if(t==='dark'||(t!=='light'&&d))document.documentElement.classList.add('dark')}catch(_){}})()` }} />
        {/* LCP preload — the hero after-card image is the measured mobile LCP
            element (verified via the Performance API), so it is preloaded with
            high priority; the before-card sits beside it above the fold and is
            preloaded too. Early fetch hints stop the browser discovering them
            late during HTML parse — the primary mobile LCP bottleneck here. */}
        <link rel="preload" as="image" href="/images/sample4_after_384.webp" fetchPriority="high" />
        <link rel="preload" as="image" href="/images/sample4_before_384.webp" fetchPriority="high" />
      </head>
      <body className="flex min-h-screen flex-col antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-2 focus:bg-paper focus:text-brand"
        >
          Skip to main content
        </a>
        {/* Site-wide structured data: brand + website */}
        <JsonLd schema={[organizationSchema(), websiteSchema()]} />
        {/* Navy bureau header with the gold rule — the document-official signature.
            z-[55]: the desktop mega-menu dropdown lives inside this header, so
            the header's OWN stacking context must outrank ToolSearch (z-50,
            root-level on the homepage/tools page) or the mega-menu paints
            underneath it no matter what z-index the dropdown itself claims —
            two different stacking contexts compare at the ancestor level, not
            the descendant's. Stays below z-[60] (CommandPalette, mobile drawer)
            so true full-screen modals still cover the header. */}
        <header className="sticky top-0 z-[55] border-b-2 border-cta bg-[hsl(222_60%_8%)]">
          <HeaderSnow />
          <div className="container relative z-10 flex h-16 items-center justify-between">
            <Link
              href="/"
              className="flex items-center gap-2.5 transition-opacity hover:opacity-90"
              aria-label="easyPhoto home"
            >
              <LogoMark className="h-9 w-9 shrink-0" onDark />
              <Wordmark className="text-[20px]" tone="light" />
            </Link>
            <div className="flex items-center gap-1">
              <MainNav onDark toolCount={SITE_COUNTS.tools} />
              <ThemeToggle />
              <MobileNav onDark />
            </div>
          </div>
        </header>

        {/* The keyed Fragment is not decoration. `children` can still be loading
            when React reaches <main>; React then retries <main> itself and loses
            its place in the page, throws error #418 and rebuilds everything the
            visitor sees. With a Fragment in between, React retries only the
            Fragment. It must keep its key: without one React drops it. */}
        <main id="main-content" className="flex-1">
          <Fragment key="page">{children}</Fragment>
        </main>

        <Footer />
        <AnalyticsBeacon />
        <DownloadToast />
        <PwaInstallHint />
        <CommandPalette />
        <AdSenseScript />
        <AutoAdsPreview />
        <IsolationBoundary />
      </body>
    </html>
  );
}
