"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface TabTool { title: string; desc: string; href: string; }
interface Tab     { id: string; label: string; tools: TabTool[]; }

const TABS: Tab[] = [
  {
    id: "document", label: "Document Photos",
    tools: [
      { title: "Passport Photo Maker",  desc: "Country sizes with published sources", href: "/passport-photo/" },
      { title: "Visa Photo Maker",      desc: "Visa photo sizes by country",           href: "/visa-photo/" },
      { title: "Baby Passport Photo",   desc: "Under-4 passport print rules",          href: "/baby-passport-photo/" },
      { title: "Resume / CV Photo",     desc: "Job applications & CVs",                href: "/tools/resume-photo/" },
      { title: "Pre-submission Check",  desc: "Check photo + signature before you submit", href: "/tools/compliance-checker/" },
      { title: "Aadhaar Photo",         desc: "How the Aadhaar photo gets changed"  , href: "/aadhaar-photo/" },
    ],
  },
  {
    id: "exam", label: "Exam Tools",
    tools: [
      { title: "Exam Application Kit",  desc: "Photo and signature for one exam",     href: "/tools/exam-package/" },
      { title: "SSC Photo Tool",        desc: "SSC MTS, CGL, CHSL",                   href: "/exam-requirements/ssc/" },
      { title: "UPSC Photo Tool",       desc: "Civil Services Exam",                   href: "/exam-requirements/upsc/" },
      { title: "Railway Photo Tool",    desc: "RRB, NTPC, Group D",                   href: "/exam-requirements/rrb/" },
      { title: "Banking Photo Tool",    desc: "IBPS, SBI, RBI, PO",                   href: "/exam-requirements/ibps/" },
      { title: "Photo + Signature Merge", desc: "Both on one image, if a form asks",   href: "/tools/photo-signature-merge/" },
    ],
  },
  {
    id: "image", label: "Image Tools",
    tools: [
      { title: "Background Remover",    desc: "Remove background from any photo",      href: "/tools/background-removal/" },
      { title: "Compress Image to KB",  desc: "Shrink to exact file size",            href: "/tools/resize-kb/" },
      { title: "White Background",      desc: "Plain white backdrop for forms",        href: "/tools/white-background/" },
      { title: "Change Image DPI",      desc: "Set to 200, 300 or custom DPI",        href: "/tools/dpi-converter/" },
      { title: "Photo with Name & Date",desc: "Name and date strip under the photo",  href: "/tools/photo-with-name-date/" },
      { title: "Face Centering",        desc: "Centre and straighten the face",        href: "/tools/face-centering/" },
    ],
  },
  {
    id: "documents", label: "ID Photos",
    tools: [
      { title: "PAN Card Photo",        desc: "Photo and signature size",              href: "/exam-requirements/pan/" },
      { title: "Voter ID Photo",        desc: "Form 6 photo size",                     href: "/exam-requirements/voter-id/" },
      { title: "Driving Licence Photo", desc: "Sarathi photo and signature",           href: "/exam-requirements/driving-licence/" },
      { title: "OCI Card Photo",        desc: "Photo and signature size",              href: "/exam-requirements/oci/" },
      { title: "Convert Image Format",  desc: "HEIC, WEBP or PNG to JPG",              href: "/convert/" },
    ],
  },
  {
    id: "signature", label: "Signature Tools",
    tools: [
      { title: "Signature Background Remover", desc: "PNG with no background",         href: "/tools/signature-background-removal/" },
      { title: "Signature Resize",      desc: "Resize to any pixel or KB size",        href: "/tools/signature-resize/" },
      { title: "Signature Crop",        desc: "Crop signature to content",             href: "/tools/signature-crop/" },
      { title: "Signature Cleaner",     desc: "Clean, trim and shrink a signature",    href: "/tools/signature-cleaner/" },
      { title: "Sign Image / Photo",    desc: "Add signature to any image",            href: "/tools/sign-image/" },
      { title: "Photo + Signature Merge",desc: "Merge photo & signature side by side", href: "/tools/photo-signature-merge/" },
    ],
  },
];

/**
 * `art` holds each tool's drawing by href (TOOL_TILE_ART). The page passes it and
 * the count, because importing them here would add every drawing, exam and
 * country rule to the browser bundle.
 */
export function ToolsTabs({ art, toolCount }: { art: Record<string, React.ReactNode>; toolCount: number }) {
  const [active, setActive] = useState(TABS[0].id);
  const tab = TABS.find((t) => t.id === active) ?? TABS[0];

  return (
    <section className="rf-band rf-on-warm">
      <div className="container">
        <div className="rf-heading rf-plain">
          <h2>All tools at your fingertips</h2>
        </div>

        <div className="rf-tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActive(t.id)}
              className={cn(active === t.id && "rf-is-on")}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="rf-card rf-tool-sheet">
          {tab.tools.map((tool) => (
            <Link key={tool.href} href={tool.href}>
              {art[tool.href]}
              <div className="rf-tool-text">
                <p>{tool.title}</p>
                <p>{tool.desc}</p>
              </div>
              <span className="rf-link">
                Open tool <ArrowRight className="rf-ic rf-arrow" />
              </span>
            </Link>
          ))}
        </div>

        <Link href="/tools/" className="rf-link">
          View all {toolCount} tools <ArrowRight className="rf-ic rf-arrow" />
        </Link>
      </div>
    </section>
  );
}
