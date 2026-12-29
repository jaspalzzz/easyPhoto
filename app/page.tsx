import Link from "next/link";
import { passportPath, visaPath } from "@/lib/makerPages";
import { TrustPills } from "@/components/site/TrustStrip";
import { HomeStarter } from "@/components/site/HomeStarter";
import { SITE_COUNTS } from "@/components/site/siteCounts";
import { StatsBand } from "@/components/site/StatsBand";
import { ChoosePath } from "@/components/site/ChoosePath";
import { FeaturedTools } from "@/components/site/FeaturedTools";
import { AiShowcase } from "@/components/site/AiShowcase";
import { PopularDocs } from "@/components/site/PopularDocs";
import { ToolsTabs } from "@/components/site/ToolsTabs";
import { WhyRejected } from "@/components/site/WhyRejected";
import { DarkTrustStrip } from "@/components/site/DarkTrustStrip";
import { Faq, HOME_FAQ } from "@/components/site/Faq";
import { JsonLd } from "@/components/seo/JsonLd";
import { softwareApplicationSchema, faqSchema } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { GUIDE_COUNT } from "@/lib/guideCount";
import { ToolSearch } from "@/components/site/ToolSearch";
import { RecentTools } from "@/components/site/RecentTools";
import { RECENT_TOOLS_SCRIPT } from "@/lib/recentTools";
import { LatestGuides } from "@/components/site/LatestGuides";
import { ArtSprite } from "@/components/site/art/ArtSprite";
import { HomeUploadArt } from "@/components/site/art/heroArt";
import { TOOL_TILE_ART } from "@/components/site/art/toolTiles";
import "./refined/base.css";
import "./refined/home.css";

export const metadata = pageMetadata({
  title: "easyPhoto — Document Photo & Form-Resize Tools for India",
  description:
    "Free tools for Indian passport photos, visa photos and exam form resizing. " +
    "Pick your country or exam — everything runs in your browser, nothing is uploaded.",
  path: "/",
});

/* Popular search terms — bottom SEO + discovery strip */
const POPULAR_SEARCHES = [
  { label: "USA Passport & Visa Photo", href: passportPath("us")                  },
  { label: "Indian Passport Photo", href: "/passport-photo/"                  },
  { label: "Voter ID Photo Resizer",href: "/exam-requirements/voter-id/"      },
  { label: "Sign on Image",         href: "/tools/sign-image/"                },
  { label: "Canada Passport Photo", href: "/canada-passport-photo/"           },
  { label: "UK Passport Photo",     href: passportPath("uk")                  },
  { label: "UPSC Photo Resize",     href: "/exam-requirements/upsc/"              },
  { label: "Signature PNG",         href: "/tools/signature-background-removal/" },
  { label: "Railway Exam Photo",    href: "/exam-requirements/rrb/"           },
  { label: "Banking Exam Photo",    href: "/exam-requirements/ibps/"              },
  { label: "Signature Resize",      href: "/tools/signature-resize/"          },
  { label: "Background Remover",    href: "/tools/background-removal/"        },
  { label: "Photo Resize 20 KB",    href: "/tools/resize-kb/?target=20"       },
  { label: "Add Signature to Photo",href: "/tools/sign-image/"                },
  { label: "Passport Size Photo",   href: "/passport-photo/"                  },
];

export default function HomePage() {
  return (
    <>
      <JsonLd
        schema={[
          softwareApplicationSchema({
            name: "easyPhoto — Document Photo & Form-Resize Tools",
            description:
              "Free tools for Indian passport photos, visa photos, exam form resizing and government document images. Everything runs in your browser, nothing is uploaded.",
            url: "/",
            category: "UtilitiesApplication",
            dateModified: "2026-12-27",
          }),
          faqSchema(HOME_FAQ),
        ]}
      />

      <div className="rf rf-home">
        <ArtSprite />

        {/* Personalisation bar for returning users */}
        <RecentTools />
        <script dangerouslySetInnerHTML={{ __html: RECENT_TOOLS_SCRIPT }} />

        {/* ── HERO ──────────────────────────────────────────────────────── */}
        <section className="rf-hero">
          <div className="container">
            <div className="rf-hero-grid">

              {/* Value proposition. Phones show the upload card first (grid rows in
                  home.css), so the first thing a phone visitor sees is the drop
                  zone, not prose or a search box — the whole point of the
                  upload-first hero. */}
              <div className="rf-hero-text">
                <p className="rf-kicker">
                  Passport · Visa · ID Card · Exam
                </p>
                <h1>
                  Passport, exam and document photos,{" "}
                  <span className="rf-marked">ready for Indian forms</span>
                </h1>
                <p className="rf-lead">
                  Free tools that work inside your browser.
                  Drop a photo to bring it under a form&apos;s KB limit, or pick your exam.
                </p>

                {/* Search sits below the value prop — discovery, not the primary
                    action. The drop zone is the primary action. */}
                <ToolSearch variant="refined" />

                <TrustPills variant="refined" />
              </div>

              {/* Upload-first card — the primary action. */}
              <HomeStarter art={<HomeUploadArt />} />
            </div>

            <StatsBand counts={SITE_COUNTS} guideCount={GUIDE_COUNT} />
          </div>
        </section>

        {/* ── CHOOSE YOUR PATH — three-path hierarchy (exam / passport / tools) ─ */}
        <ChoosePath />

        {/* ── FEATURED TOOLS — "Everything you need in one place" ─────── */}
        <FeaturedTools />

        {/* ── WHY PHOTOS GET REJECTED (pain) ───────────────────────────── */}
        <WhyRejected />

        {/* ── AI SHOWCASE — 3-panel before/AI/after + 4-step strip ─────── */}
        <AiShowcase />

        {/* ── POPULAR DOCS + EXAMS + STATS ─────────────────────────────── */}
        <PopularDocs />

        {/* ── ALL TOOLS — tabbed ────────────────────────────────────────── */}
        <ToolsTabs art={TOOL_TILE_ART} toolCount={SITE_COUNTS.tools} />

        {/* ── LATEST GUIDES — the site's written work, previously unreachable
               from the homepage ────────────────────────────────────────── */}
        <LatestGuides />

        {/* ── DARK TRUST STRIP ─────────────────────────────────────────── */}
        <DarkTrustStrip />

        {/* ── POPULAR SEARCHES ──────────────────────────────────────────── */}
        <section className="rf-band rf-on-paper rf-searches-band">
          <div className="container">
            <p className="rf-searches-title">Popular Searches</p>
            <div className="rf-searches">
              {POPULAR_SEARCHES.map((s) => (
                <Link key={s.href + s.label} href={s.href}>
                  {s.label}
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* ── FAQ ───────────────────────────────────────────────────────── */}
        <section className="rf-band rf-on-paper">
          <div className="container">
            <Faq noSchema variant="refined" />
          </div>
        </section>
      </div>
    </>
  );
}
