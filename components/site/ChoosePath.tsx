import * as React from "react";
import { ArrowRight } from "lucide-react";
import { PathExamArt, PathPassportArt, PathToolsArt } from "@/components/site/art/homeArt";
import { SITE_COUNTS } from "@/components/site/siteCounts";
import { TrackedLink } from "@/components/site/TrackedLink";
import type { HomepagePath } from "@/lib/analytics";

/*
 * ChoosePath — the three-path homepage hierarchy.
 * ------------------------------------------------
 * Sits directly below the hero. Its only job is to make the three ways to use
 * easyPhoto obvious at a glance, WITHOUT hiding any of them:
 *
 *   1. Exam & Government Applications  — India-first, the business focus.
 *   2. Passport & Visa Photos          — prominent, global, revenue-oriented.
 *   3. Document Utilities              — photo, signature and image tools.
 *
 * Additive by design: it links into existing hub routes only (no new URLs) and
 * complements — does not replace — the sections further down the page. Counts
 * come from SITE_COUNTS so they match every other page.
 */

interface Path {
  analyticsPath: HomepagePath;
  art: React.ReactNode;
  eyebrow: string;
  title: React.ReactNode;
  desc: string;
  href: string;
  cta: string;
  /** Sub-links surfaced as chips — the most-searched entries per path. */
  chips: { label: string; href: string }[];
  /** Strategically emphasised path gets the large card + "Start here" flag. */
  featured?: boolean;
}

const PATHS: Path[] = [
  {
    analyticsPath: "exam",
    art: <PathExamArt />,
    eyebrow: "Exam & Government",
    title: (
      <>
        Exam &amp; Government <span className="whitespace-nowrap">Applications</span>
      </>
    ),
    desc: `Photo and signature sizes for ${SITE_COUNTS.examPages} Indian exam, recruitment and ID forms. Each page links the authority's own notice and gives the date it was checked.`,
    href: "/exam-requirements/",
    cta: "Find your exam or form",
    chips: [
      { label: "SSC", href: "/exam-requirements/ssc/" },
      { label: "UPSC", href: "/exam-requirements/upsc/" },
      { label: "Voter ID", href: "/exam-requirements/voter-id/" },
      { label: "Railway", href: "/exam-requirements/rrb/" },
      { label: "Banking", href: "/exam-requirements/ibps/" },
    ],
    featured: true,
  },
  {
    analyticsPath: "passport",
    art: <PathPassportArt />,
    eyebrow: "Passport & Visa",
    title: <>Passport &amp; Visa Photos</>,
    desc: `Passport and visa photo sizes for ${SITE_COUNTS.countryPages} countries and regions, with the background each one asks for and a link to where the rule comes from.`,
    href: "/passport-photo/",
    cta: "Make a passport or visa photo",
    chips: [
      { label: "India", href: "/passport-photo/" },
      { label: "USA", href: "/us-passport-photo/" },
      { label: "UK", href: "/uk-passport-photo/" },
      { label: "Canada", href: "/canada-passport-photo/" },
      { label: "Schengen", href: "/schengen-visa-photo/" },
    ],
  },
  {
    analyticsPath: "utilities",
    art: <PathToolsArt />,
    eyebrow: "Document Utilities",
    title: <>Document Utilities</>,
    desc: `${SITE_COUNTS.tools} free tools to resize, compress, clean up and sign photos and signatures.`,
    href: "/tools/",
    cta: "Open all tools",
    chips: [
      { label: "Sign", href: "/tools/sign-image/" },
      { label: "Resize to KB", href: "/tools/resize-kb/" },
      { label: "Remove BG", href: "/tools/background-removal/" },
      { label: "Name & date", href: "/tools/photo-with-name-date/" },
      { label: "Change DPI", href: "/tools/dpi-converter/" },
    ],
  },
];

function PathCard({ path }: { path: Path }) {
  const { analyticsPath, art, eyebrow, title, desc, href, cta, chips, featured } = path;
  return (
    <div className={`rf-card ${featured ? "rf-path-main" : "rf-path-side"}`}>
      <div className="rf-path-art">
        {art}
        {featured && <span className="rf-flag">Start here</span>}
      </div>

      <div className="rf-path-body">
        <p className="rf-kicker">{eyebrow}</p>
        <h3>{title}</h3>
        <p>{desc}</p>

        {/* Sub-links — the most-searched entries for this path */}
        <div className="rf-chips">
          {chips.map((c) => (
            <TrackedLink
              key={c.href + c.label}
              href={c.href}
              event={{ name: "path_select", path: analyticsPath }}
            >
              {c.label}
            </TrackedLink>
          ))}
        </div>

        <TrackedLink
          href={href}
          event={{ name: "path_select", path: analyticsPath }}
          className={featured ? "rf-btn-gold" : "rf-link"}
        >
          {cta}
          <ArrowRight className="rf-ic rf-arrow" aria-hidden="true" />
        </TrackedLink>
      </div>
    </div>
  );
}

export function ChoosePath() {
  return (
    <section className="rf-band rf-on-white">
      <div className="container">
        {/* Broad promise — passport and exam users both belong here */}
        <div className="rf-heading">
          <h2>
            Prepare application photos &amp; documents using{" "}
            <span className="rf-marked">published specs</span>
          </h2>
          <p>
            Pick your path. Each requirement page links the official source and says when a figure is not from one.
          </p>
        </div>

        <div className="rf-paths">
          {PATHS.map((p) => (
            <PathCard key={p.href} path={p} />
          ))}
        </div>
      </div>
    </section>
  );
}
