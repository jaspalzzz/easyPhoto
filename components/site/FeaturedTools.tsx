import * as React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ExamKitArt, IdCardsArt, ResizeStackArt, SignatureArt } from "@/components/site/art/cardArt";
import { PrintSheetArt } from "@/components/site/art/homeArt";
import { SITE_COUNTS } from "@/components/site/siteCounts";

/* ── data ─────────────────────────────────────────────────────────────── */

const PASSPORT = {
  href: "/passport-photo/",
  cta: "Make a passport photo",
  includes: ["All countries", "Take with camera", "Print sheet", "Name & date strip"],
  outcome:
    "Start from a clear front-facing photo taken from a little distance. The maker crops it to your country's size and head height and sets a plain background, then you check it before downloading.",
};

interface Card {
  art: React.ReactNode;
  title: string;
  outcome: string;
  includes: string[];
  href: string;
  cta: string;
  vtName?: string;
}

const BOTTOM_CARDS: Card[] = [
  {
    art: <ExamKitArt />,
    title: "Exam Application Kit",
    outcome:
      "Pick your exam and prepare each file its form asks for — SSC, UPSC, Railway, Banking and more.",
    includes: ["Photo + signature", "Photo issue checker", `Settings for ${SITE_COUNTS.examKitForms} exams & forms`],
    href: "/tools/exam-package/",
    cta: "Build your exam kit",
    vtName: "feat-exam",
  },
  {
    art: <SignatureArt />,
    title: "Signature Tools",
    outcome:
      "Turn a paper signature into a clean, transparent PNG that's ready to drop into any form.",
    includes: ["Transparent PNG", "Remove background", "Crop & resize"],
    href: "/tools/#signature",
    cta: "Prepare a signature",
    vtName: "feat-signature",
  },
  {
    art: <ResizeStackArt />,
    title: "Image Processing",
    outcome:
      "Compress a photo under a KB limit, give it a plain white background or change its DPI.",
    includes: ["Resize to KB", "White background", "Change DPI"],
    href: "/tools/",
    cta: "Open image tools",
    vtName: "feat-image",
  },
  {
    art: <IdCardsArt />,
    title: "ID Photos",
    outcome:
      "Photo and signature sizes for PAN, voter ID and driving licence applications, each with a link to the official source.",
    includes: ["PAN card", "Voter ID", "Driving licence"],
    href: "/exam-requirements/",
    cta: "Open ID forms",
    vtName: "feat-pdf",
  },
];

/* ── task card ────────────────────────────────────────────────────────── */

function BottomCard({ card }: { card: Card }) {
  const { art, title, outcome, includes, href, cta, vtName } = card;
  return (
    <Link
      href={href}
      className="rf-task"
      {...(vtName ? { style: { viewTransitionName: vtName } as React.CSSProperties } : {})}
    >
      <span className="rf-task-art">{art}</span>
      <div className="rf-task-body">
        <h3>{title}</h3>
        <p>{outcome}</p>
        <div className="rf-facts">
          {includes.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
        <span className="rf-link">
          {cta}
          <ArrowRight className="rf-ic rf-arrow" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

/* ── component ─────────────────────────────────────────────────────────── */

export function FeaturedTools() {
  return (
    <section className="rf-band rf-on-paper">
      <div className="container">

        {/* heading */}
        <div className="rf-heading rf-with-link">
          <div>
            <p className="rf-kicker">Popular tasks</p>
            <h2>
              What do you need to{" "}
              <span className="rf-marked">get done?</span>
            </h2>
          </div>
          <Link href="/tools/" className="rf-link rf-from-sm">
            View all {SITE_COUNTS.tools} tools <ArrowRight className="rf-ic rf-arrow" aria-hidden="true" />
          </Link>
        </div>

        {/* 1. Hero — Passport & Visa */}
        <Link
          href={PASSPORT.href}
          className="rf-feature"
          style={{ viewTransitionName: "feat-passport" } as React.CSSProperties}
        >
          <div className="rf-feature-body">
            <span className="rf-popular">✦ Most popular</span>
            <h3>Passport &amp; Visa Photo</h3>
            <p>{PASSPORT.outcome}</p>
            <div className="rf-facts">
              {PASSPORT.includes.map((item) => (
                <span key={item}>{item}</span>
              ))}
            </div>
            <span className="rf-btn-gold">
              {PASSPORT.cta}
              <ArrowRight className="rf-ic rf-arrow" aria-hidden="true" />
            </span>
          </div>
          <span className="rf-feature-art">
            <PrintSheetArt />
          </span>
        </Link>

        {/* 2–5. Secondary cards */}
        <div className="rf-tasks">
          {BOTTOM_CARDS.map((card) => (
            <BottomCard key={card.href} card={card} />
          ))}
        </div>

        {/* mobile "view all" */}
        <div className="rf-below-sm">
          <Link href="/tools/" className="rf-link">
            View all {SITE_COUNTS.tools} tools <ArrowRight className="rf-ic rf-arrow" aria-hidden="true" />
          </Link>
        </div>

      </div>
    </section>
  );
}
