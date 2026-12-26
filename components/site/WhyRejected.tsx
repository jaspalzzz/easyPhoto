import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  FaultBackgroundArt, FaultDimensionsArt, FaultEyesArt,
  FaultHeadSizeArt, FaultLightingArt, FaultOffCentreArt,
} from "@/components/site/art/homeArt";

/* ── data ─────────────────────────────────────────────────────────────── */

interface Reason { art: React.ReactNode; label: string; detail: string; }
const REASONS: Reason[] = [
  { art: <FaultHeadSizeArt />,    label: "Wrong head size",      detail: "Head too small or too large for the required frame"  },
  { art: <FaultBackgroundArt />,  label: "Incorrect background",  detail: "Non-white, patterned or busy background"             },
  { art: <FaultLightingArt />,    label: "Poor lighting",          detail: "Shadows on face or uneven illumination"              },
  { art: <FaultOffCentreArt />,   label: "Face not centered",      detail: "Face not properly aligned in the frame"             },
  { art: <FaultDimensionsArt />,  label: "Wrong dimensions",       detail: "Photo size or aspect ratio doesn't match"           },
  { art: <FaultEyesArt />,        label: "Eyes not visible",       detail: "Eyes covered, closed or hair/glare blocking eyes"   },
];

/*
 * What the checker actually does with each item. Size and format are read
 * from the file, so they are exact. Face, background and lighting come from
 * on-device detection and sampling: they are estimates that raise a warning,
 * never a "pass" (see /how-photo-checking-works/). Eye visibility and glare
 * are not checked at all, so they are not listed here.
 */
type CheckKind = "Measured" | "Estimate";
const CHECKS: { label: string; kind: CheckKind }[] = [
  { label: "Pixel size and ratio", kind: "Measured" },
  { label: "File size and format", kind: "Measured" },
  { label: "Head size in the frame", kind: "Estimate" },
  { label: "Face centred and level", kind: "Estimate" },
  { label: "Plain, light background", kind: "Estimate" },
  { label: "Even lighting", kind: "Estimate" },
];

/* The sample photo's own result, shown as an example. */
const RESULTS = [
  { attr: "Pixel size",    val: "Matches"      },
  { attr: "File size",     val: "Within limit" },
  { attr: "Head size",     val: "No warning"   },
  { attr: "Face position", val: "No warning"   },
  { attr: "Background",    val: "No warning"   },
  { attr: "Lighting",      val: "No warning"   },
];

/* ── component ────────────────────────────────────────────────────────── */

export function WhyRejected() {
  return (
    <section>
      <div className="rf-band rf-on-warm">
        <div className="container">
          <div className="rf-heading">
            <div>
              <p className="rf-kicker">Common Mistakes</p>
              <h2>
                Why photos get{" "}
                <span className="rf-marked">rejected</span>
              </h2>
            </div>
            <p>
              Most returned photos fail on something you can see or measure. easyPhoto
              measures the file exactly and estimates the face, background and lighting,
              so you can fix a problem before you submit.
            </p>
          </div>

          <h3 className="rf-reasons-title">Common reasons for rejection</h3>
          <div className="rf-reasons">
            {REASONS.map(({ art, label, detail }) => (
              <div key={label} className="rf-reason">
                <span className="rf-reason-photo">{art}</span>
                <div>
                  <p>{label}</p>
                  <p className="rf-from-sm">{detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rf-band rf-on-navy rf-checks">
        <div className="container">
          <div className="rf-checks-grid">
            {/* What each check is, not a fixed result */}
            <div className="rf-checks-list">
              <div className="rf-checks-head">
                <h3>Automated photo checks</h3>
                <span className="rf-check-mark">✓</span>
              </div>
              <div className="rf-rows">
                {CHECKS.map(({ label, kind }) => (
                  <div key={label}>
                    <span>{label}</span>
                    <span className={kind === "Measured" ? "rf-how rf-measured" : "rf-how"}>{kind}</span>
                  </div>
                ))}
              </div>
              <p className="rf-checks-note">
                An estimate can only warn. Eyes, glare and expression are for you to check.
              </p>
            </div>

            <div className="rf-checks-photo">
              <h3>Example: the sample photo</h3>
              <div className="rf-framed">
                <Image
                  src="/images/sample6_after_280.webp"
                  alt="Example passport photo used for the sample check"
                  width={280}
                  height={360}
                  loading="lazy"
                />
              </div>
            </div>

            <div className="rf-checks-result">
              <div className="rf-checks-head">
                <p className="rf-verdict">No issues found</p>
                <p>Example result for the sample photo above</p>
              </div>
              <div className="rf-rows">
                {RESULTS.map(({ attr, val }) => (
                  <div key={attr}>
                    <span className="rf-check-mark">✓</span>
                    <span>{attr}</span>{" "}
                    <span className="rf-value">{val}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rf-checks-cta">
            <p>
              Check your own photo against the size your form lists. The result shows
              which parts were measured and which are estimates.
            </p>
            <Link href="/tools/compliance-checker/" className="rf-btn-gold">
              Check a photo <ArrowRight className="rf-ic rf-arrow" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
