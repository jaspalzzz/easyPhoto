import Link from "next/link";
import { ShieldCheck, Lock, Gift, ArrowRight } from "lucide-react";
import { effectivePrintMm } from "@/lib/countrySpecs";
import { hubCountries } from "@/lib/makerPages";
import { isDeindexed } from "@/lib/deindexed";
import { HeroStarter } from "@/components/site/HeroStarter";
import { BeforeAfterSlider } from "@/components/site/BeforeAfterSlider";
import { Flag } from "@/components/site/Flag";
import { TrustStrip } from "@/components/site/TrustStrip";
import { ExploreTools } from "@/components/site/ExploreTools";
import { Faq, type FaqItem } from "@/components/site/Faq";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  breadcrumbSchema,
  faqSchema,
  softwareApplicationSchema,
  howToSchema,
  type Crumb,
} from "@/lib/schema";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { AdSlot } from "@/components/site/AdSlot";
import { SideAdFrame } from "@/components/site/SideAdFrame";

const HERO_TRUST = [
  { Icon: ShieldCheck, text: "Country-specific requirements with linked sources" },
  { Icon: Lock,        text: "Your photo is never uploaded" },
  { Icon: Gift,        text: "Free — no sign-up required" },
];

/** Shared landing page for the generic Passport / Visa photo maker. */
export function DocPhotoLanding({
  kind,
  h1,
  intro,
  faqItems,
  path,
  dateModified,
  afterIntro,
  withAds = false,
}: {
  kind: "passport" | "visa";
  h1: string;
  intro: string;
  faqItems: FaqItem[];
  path: string;
  /** ISO date the page content / specs were last reviewed. Adds freshness signal to schema. */
  dateModified?: string;
  /** Optional links under the intro (e.g. print, KB and name & date tools). */
  afterIntro?: React.ReactNode;
  /**
   * Ad positions (owner, 3 Dec 2026; /passport-photo/ only, the visa hub is
   * isolated): below the country boxes, between the trust and tools
   * sections, and a 160×600 unit in each side margin on screens >= 1280 px
   * (the right one from 1100 px). The content narrows so the side units
   * fit. Never at the top and never inside the maker card.
   */
  withAds?: boolean;
}) {
  const doc = kind === "passport" ? "passport" : "visa";
  // Same single source as the picker (hubCountries) → the two sections cannot
  // disagree on which countries are shown. The picker keeps every country (it
  // only sets the tool's size); the link grid skips makers taken out of the
  // index, so the hub never sends a visitor to a page we hid as thin.
  const sizeByCountry = hubCountries(kind).filter((c) => !isDeindexed(c.path)).map((c) => ({
    key: c.key,
    flag: c.flag,
    label: c.label,
    href: c.path,
    mm: effectivePrintMm(c.spec),
  }));

  const crumbs: Crumb[] = [
    { name: "Home", path: "/" },
    { name: h1, path },
  ];

  // With ads, the column is narrower; from 1024 px SideAdFrame sets it to the
  // same width as every other page with ads, with a side unit on each side.
  const page = (
    <div className={`container pb-10 pt-4 ${withAds ? "max-w-5xl" : "max-w-6xl"}`}>
      {/* Preload the above-fold hero image so it is the LCP candidate, not a
          late-discovered asset. Place it before the JsonLd to maximise parse order. */}
      <link
        rel="preload"
        as="image"
        href="/images/sample8_before_1782053095391.webp"
        fetchPriority="high"
      />
      <JsonLd
        schema={[
          breadcrumbSchema(crumbs),
          softwareApplicationSchema({
            name: h1,
            description: intro,
            url: path,
            ...(dateModified ? { dateModified } : {}),
          }),
          faqSchema(faqItems),
          howToSchema({
            name: `How to make a ${doc} photo online`,
            description: `Prepare a ${doc} photo for your country in your browser in three steps.`,
            steps: [
              { name: "Choose your country", text: `Select the country you need the ${doc} photo for.` },
              { name: "Upload your photo", text: "Drop in a clear, front-facing photo — it stays on your device." },
              { name: "Download", text: `We size the head and set the background; check the result and the current destination instructions.` },
            ],
          }),
        ]}
      />
      <Breadcrumbs crumbs={crumbs} />

      {/* ── Tool-handy hero: maker top-right, transformer visual left ────
          DOM order is heading → tool → visual so on mobile the tool sits right
          under the heading (reachable, no scroll); on desktop CSS grid places
          the tool in the right column and the visual lower-left. */}
      {/* With ads, the second row takes the extra height of the taller tool
          column, so the picture stays right under the heading. */}
      <section
        className={`grid grid-cols-1 gap-8 lg:grid-cols-[2fr_3fr] lg:items-start lg:gap-x-12 lg:gap-y-6 ${withAds ? "lg:grid-rows-[auto_1fr]" : ""}`}
      >
        {/* Heading — top-left */}
        <div className="max-sm:-mb-4 lg:col-start-1 lg:row-start-1">
          <span className="eyebrow text-brand">
            {kind === "passport" ? "Passport" : "Visa"} photo maker
          </span>
          <h1 className="mt-2.5 text-3xl font-semibold tracking-tight text-ink sm:text-[36px] sm:leading-[1.08]">
            {h1}
          </h1>
          <p className="mt-3.5 text-[15px] leading-relaxed text-muted-foreground">
            {intro}
          </p>
          {afterIntro}
        </div>

        {/* Tool — top-right (handy), spans both rows on desktop */}
        <div className="flex flex-col gap-6 lg:col-start-2 lg:row-start-1 lg:row-span-2">
          <HeroStarter kind={kind} />
          <ul className="space-y-2.5">
            {HERO_TRUST.map(({ Icon, text }) => (
              <li key={text} className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft">
                  <Icon className="h-3.5 w-3.5 text-brand" strokeWidth={2} />
                </span>
                <span className="text-[12px] leading-snug text-ink">{text}</span>
              </li>
            ))}
          </ul>
          {/* Under the maker and its trust points, never inside the maker. On
              a desktop it fills the gap beside the before/after picture; on a
              phone it sits between the trust points and the picture
              (4 Dec 2026: phones had no ad for the first 3.3 screens).
              Below lg the before/after slider (a drag control) follows it
              after the 32 px grid gap; the extra 16 px keeps 48 px of clear
              space between the ad and the slider (house rule, 17 Dec 2026). */}
          {withAds && <AdSlot placement="passport-hero" className="!my-0 max-lg:!mb-4" />}
        </div>

        {/* Transformer image — lower-left on desktop. It stays in view beside
            the tool, which grows long once a photo is made, so the left column
            isn't left empty (owner, 15 Dec 2026). */}
        <div className="lg:sticky lg:top-24 lg:col-start-1 lg:row-start-2 lg:self-start">
          <BeforeAfterSlider
            beforeSrc="/images/sample8_before_1782053095391.webp"
            afterSrc="/images/sample8_after_1782053120267.webp"
            caption="Drag to compare — AI crop, white background & sizing"
            className="lg:mx-0 max-w-[400px]"
            priority
          />
        </div>
      </section>

      <section className="mt-14">
        {/* Section header */}
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <span className="eyebrow text-brand">Sizes with linked sources</span>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink">
              {kind === "passport" ? "Passport" : "Visa"} photo size by country
            </h2>
          </div>
          <Link
            href={kind === "passport" ? "/visa-photo/" : "/passport-photo/"}
            className="hidden shrink-0 items-center gap-1 text-[12px] font-semibold text-brand hover:underline sm:flex"
          >
            View all countries <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Hero cards — first 4 countries */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {sizeByCountry.slice(0, 4).map((c) => (
            <Link
              key={c.key}
              href={c.href}
              className="lift-card group flex flex-col items-center gap-3 p-5 text-center"
            >
              <Flag country={c.flag} className="h-11 w-[68px] rounded-md ring-1 ring-hairline" />
              <div>
                <p className="text-[14px] font-bold leading-tight text-ink">{c.label}</p>
                <p className="mt-1 text-xs font-medium text-muted-foreground">
                  {c.mm.width}×{c.mm.height} mm
                </p>
              </div>
              <span className="flex items-center gap-1 text-[12px] font-semibold text-brand">
                Make photo
                <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" strokeWidth={2.5} />
              </span>
            </Link>
          ))}
        </div>

        {/* More countries — compact flag chips */}
        <p className="mb-2 mt-6 text-[12px] font-bold uppercase tracking-widest text-muted-foreground">
          More countries
        </p>
        <div className="flex flex-wrap gap-2">
          {sizeByCountry.slice(4).map((c) => (
            <Link
              key={c.key}
              href={c.href}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-card px-2.5 py-1 text-[12px] font-medium text-ink transition-colors hover:border-hairline-strong hover:bg-white"
            >
              <Flag country={c.flag} className="h-3 w-[1.05rem] rounded-[2px]" />
              {c.label}
              <span className="text-xs text-muted-foreground">
                {c.mm.width}×{c.mm.height}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {withAds && <AdSlot placement="passport-mid" className="mb-0 mt-12" />}

      <section className="mt-14">
        <div className="mb-6 border-b border-hairline pb-4">
          <h2 className="text-xl font-semibold tracking-tight">
            Why people trust easyPhoto
          </h2>
        </div>
        <TrustStrip />
      </section>

      {withAds && <AdSlot placement="passport-lower" className="mb-0 mt-12" />}

      <ExploreTools
        className="mt-14"
        heading="More free tools"
        subtitle="Resize, compress, sign and convert — all on-device, no sign-up."
      />

      <section className="mt-12">
        <Faq items={faqItems} noSchema />
      </section>
    </div>
  );

  if (!withAds) return page;
  return (
    <SideAdFrame placement="passport-side">
      {page}
    </SideAdFrame>
  );
}
