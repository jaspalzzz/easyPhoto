/**
 * Schema.org (JSON-LD) builders — pure functions returning plain objects.
 * ----------------------------------------------------------------------
 * Render them with <JsonLd> (components/seo/JsonLd.tsx), which adds @context
 * and escapes the output. Use stable @id values so nodes can reference each
 * other across the @graph (Organization ← WebSite ← WebPage).
 */

import { SITE_URL, SITE_NAME } from "./site";
import { absoluteUrl } from "./seo";
import { AUTHOR } from "./author";

export const ORG_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;
/**
 * Canonical author node @id. The full Person (name, bio, sameAs, knowsAbout…)
 * is defined once on /authors/jaspal-kumar/; every other page keeps its own
 * inline author properties (Google evaluates structured data per page and does
 * not resolve @id across pages) but shares this @id so the entity is identified
 * consistently everywhere.
 */
export const AUTHOR_ID = `${absoluteUrl(AUTHOR.url)}#person`;

/** Publisher/brand. Add real social profiles to `sameAs` when available. */
export function organizationSchema() {
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: SITE_NAME,
    alternateName: ["easyPhoto", "Easy Photo", "easyphoto.in"],
    url: SITE_URL,
    // Canonical brand description — this is what AI assistants (ChatGPT, Gemini,
    // Perplexity) and Google surface when asked "what is easyPhoto?".
    description:
      "easyPhoto is a free, privacy-first web app for creating passport and visa " +
      "photos to selected country presets and preparing application documents. " +
      "It crops photos using recorded head-size and background rules, resizes photos and " +
      "signatures to selected KB and pixel targets for exam and government forms, and " +
      "cleans, crops and places signatures — all running entirely in the user's browser, " +
      "with no upload, no sign-up and no watermark.",
    slogan: "Private tools for document-photo preparation.",
    knowsAbout: [
      "Passport photo requirements",
      "Visa photo specifications",
      "Indian government exam photo and signature size limits",
      "Image compression and resizing to KB",
      "Background removal and white-background photos",
      "Signature cleanup, cropping and resizing for online forms",
    ],
    logo: {
      "@type": "ImageObject",
      url: absoluteUrl("/icon-512.png"),
      width: 512,
      height: 512,
    },
    // Verified brand profiles — ties easyPhoto together as an entity for Google.
    // Add more (Instagram, X, YouTube, Facebook) here as they go live.
    // Product Hunt: confirmed live and linking easyphoto.in on 15 Oct 2026. "easyPhoto"
    // is shared by unrelated apps; these profiles tell Google which one we are.
    sameAs: [
      "https://www.pinterest.com/easyphoto0604/",
      "https://www.producthunt.com/products/easyphoto",
    ],
    // Named founder strengthens entity disambiguation for AI knowledge graphs.
    founder: {
      "@type": "Person",
      "@id": AUTHOR_ID,
      name: AUTHOR.name,
      url: absoluteUrl(AUTHOR.url),
      sameAs: AUTHOR.sameAs,
      jobTitle: AUTHOR.title,
    },
  };
}

export function websiteSchema() {
  return {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    // Google's "site name in search results" feature reads exactly this pair
    // from the homepage's WebSite JSON-LD — name shown, alternateName as the
    // fallback/disambiguation (instead of the bare domain).
    name: SITE_NAME,
    alternateName: ["easyPhoto", "Easy Photo", "easyphoto.in"],
    url: SITE_URL,
    publisher: { "@id": ORG_ID },
    inLanguage: "en-IN",
    // Enables Google Sitelinks Searchbox for brand queries. The q= param is
    // consumed client-side by ToolSearch on /tools/ page load.
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${SITE_URL}/tools/?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export interface Crumb {
  name: string;
  path: string;
}

export function breadcrumbSchema(items: Crumb[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: absoluteUrl(it.path),
    })),
  };
}

export function softwareApplicationSchema(opts: {
  name: string;
  description: string;
  url: string;
  category?: string;
  /** ISO date (YYYY-MM-DD) the spec was last verified — surfaces freshness. */
  dateModified?: string;
}) {
  return {
    "@type": "SoftwareApplication",
    "@id": `${absoluteUrl(opts.url)}#app`,
    name: opts.name,
    description: opts.description,
    url: absoluteUrl(opts.url),
    applicationCategory: opts.category ?? "UtilitiesApplication",
    operatingSystem: "Any (modern web browser)",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    isAccessibleForFree: true,
    ...(opts.dateModified ? { dateModified: opts.dateModified } : {}),
  };
}

export function faqSchema(items: { q: string; a: string }[]) {
  return {
    "@type": "FAQPage",
    mainEntity: items.map((it) => ({
      "@type": "Question",
      name: it.q,
      acceptedAnswer: { "@type": "Answer", text: it.a },
    })),
  };
}

/**
 * @deprecated Google removed HowTo rich results (Sept 2023), so this markup gets
 * no SERP feature and only adds page weight. Emits nothing — kept as a typed
 * no-op so existing callers don't break; <JsonLd> filters the null out. Remove
 * the call sites when convenient.
 */
export function howToSchema(_opts: {
  name: string;
  description: string;
  steps: { name: string; text: string }[];
}): null {
  return null;
}

export function collectionPageSchema(opts: {
  name: string;
  description: string;
  url: string;
}) {
  return {
    "@type": "CollectionPage",
    name: opts.name,
    description: opts.description,
    url: absoluteUrl(opts.url),
  };
}

export function webPageSchema(opts: {
  name: string;
  description: string;
  url: string;
  dateModified?: string;
  /** Named-person reviewer/author — the "Who" E-E-A-T signal, same pattern as BlogPosting.author. */
  author?: { name: string; url: string };
}) {
  return {
    "@type": "WebPage",
    "@id": `${absoluteUrl(opts.url)}#webpage`,
    name: opts.name,
    description: opts.description,
    url: absoluteUrl(opts.url),
    isPartOf: { "@id": WEBSITE_ID },
    ...(opts.dateModified ? { dateModified: opts.dateModified } : {}),
    ...(opts.author
      ? { author: { "@type": "Person", "@id": AUTHOR_ID, name: opts.author.name, url: opts.author.url } }
      : {}),
  };
}
