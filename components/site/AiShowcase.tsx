/**
 * AiShowcase — automated checks for measurable details
 * One frame, three columns (original → checks → prepared photo) + 4 numbered steps
 */

import Image from "next/image";
import {
  StepBackgroundArt,
  StepCropArt,
  StepFindFaceArt,
  StepResizeArt,
} from "@/components/site/art/homeArt";
import { cn } from "@/lib/utils";

/* ── data ─────────────────────────────────────────────────────────────── */

const BEFORE_ISSUES = [
  { n: 1, title: "Busy Background",    desc: "Background not plain"   },
  { n: 2, title: "Uneven Lighting",    desc: "Shadows on face"        },
  { n: 3, title: "Face Not Centered",  desc: "Not aligned properly"   },
  { n: 4, title: "Wrong Size & Ratio", desc: "Incorrect crop & ratio" },
];

/*
 * The sample photo's result, labelled as an example. Size is measured from
 * the file; head, face, eye line, background and lighting are estimates from
 * on-device detection, which can raise a warning but never "pass" a photo.
 */
interface AiCheck { label: string; kind: "Measured" | "Estimate"; }
const AI_CHECKS: AiCheck[] = [
  { label: "Dimensions",    kind: "Measured" },
  { label: "Head size",     kind: "Estimate" },
  { label: "Face centred",  kind: "Estimate" },
  { label: "Eye line",      kind: "Estimate" },
  { label: "Background",    kind: "Estimate" },
  { label: "Lighting",      kind: "Estimate" },
];

const MINI_STEPS = [
  { label: "Find face",  Art: StepFindFaceArt   },
  { label: "Crop",       Art: StepCropArt       },
  { label: "Background", Art: StepBackgroundArt },
  { label: "Resize",     Art: StepResizeArt     },
];

const FLOW_STEPS = [
  { n: 1, title: "Add a photo",     desc: "A clear front-facing photo, taken from a little distance" },
  { n: 2, title: "Automatic crop",  desc: "Cropped and sized to the document you picked"            },
  { n: 3, title: "Read warnings",   desc: "Retake if a warning points to blur, shadow or tilt"      },
  { n: 4, title: "Download",        desc: "Open the file and compare it with your form"             },
];

/* ── main component ───────────────────────────────────────────────────── */

export function AiShowcase() {
  return (
    <section className="rf-band rf-on-white">
      <div className="container">

        {/* ── heading ── */}
        <div className="rf-heading">
          <div>
            <p className="rf-kicker">Automated photo preparation</p>
            <h2>Automated checks for measurable details</h2>
          </div>
          <p>
            From an everyday photo to one cropped and sized for the document you pick.
            <span className="rf-own-line">
              Example walkthrough below, shown with a sample photo.
            </span>
          </p>
        </div>

        <div className="rf-walk">

          {/* ── original photo ── */}
          <div className="rf-walk-col rf-walk-before">
            <div className="rf-walk-top">
              <div className="rf-walk-cap">
                <h3>Original photo</h3>
                <span className="rf-tag rf-is-bad">Needs Improvement</span>
              </div>
              <div className="rf-walk-original">
                <Image
                  src="/images/sample2_before_280.webp"
                  alt="Example photo before it is cropped and sized"
                  width={280}
                  height={280}
                />
                {/* home.css puts each number on its fault */}
                {BEFORE_ISSUES.map(({ n }) => (
                  <span key={n} className="rf-pin" aria-hidden="true">
                    {n}{" "}
                  </span>
                ))}
              </div>
            </div>
            <ul className="rf-flaws">
              {BEFORE_ISSUES.map(({ n, title, desc }) => (
                <li key={n}>
                  <span>{n}</span>
                  <div>
                    <p>{title}</p>
                    <p>{desc}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* ── automated photo checks. The step pictures are shown above the
                 table (home.css); the HTML keeps the reading order. ── */}
          <div className="rf-walk-col rf-walk-checks">
            <div className="rf-walk-cap">
              <span className="rf-check-mark">✓</span>
              <h3>Automated photo checks</h3>
              <span className="rf-tag">Example</span>
            </div>
            <div className="rf-walk-text">
              <div className="rf-tally">
                <div className="rf-zero">
                  <span>0</span>
                  <span>warnings</span>
                </div>
                <div className="rf-tally-table">
                  <div className="rf-tally-head">
                    <span>Check</span>
                    <span>How</span>
                  </div>
                  <ul>
                    {AI_CHECKS.map(({ label, kind }) => (
                      <li key={label}>
                        <span>{label}</span>{" "}
                        <span className={cn("rf-how", kind === "Measured" && "rf-measured")}>
                          {kind}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="rf-aside-note">
                <p>Example: no warnings on the sample photo</p>
                <p>
                  Size is measured exactly. The other rows are estimates: they can warn you, not approve the photo.
                </p>
              </div>
            </div>
            <div className="rf-walk-steps">
              {MINI_STEPS.map(({ label, Art }) => (
                <div key={label}>
                  <Art />
                  <span className="rf-from-sm rf-step-cap">
                    <b>✓</b> <span>{label}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* ── prepared photo ── */}
          <div className="rf-walk-col rf-walk-after">
            <div className="rf-walk-top">
              <div className="rf-walk-cap">
                <h3>Prepared photo</h3>
                <span className="rf-tag rf-is-good">35 × 45 mm</span>
              </div>
              <div className="rf-walk-prepared">
                <div className="rf-framed">
                  <Image
                    src="/images/sample2_after_256.webp"
                    alt="Example photo after cropping to 35 × 45 mm"
                    width={256}
                    height={256}
                  />
                </div>
                <div className="rf-size-w">
                  <span className="rf-from-sm">35 mm</span>
                </div>
                <div className="rf-size-h">
                  <span className="rf-from-sm">45 mm</span>
                </div>
              </div>
            </div>
            <div className="rf-walk-text">
              <p>Sized to the document you pick</p>
              <p>
                The millimetre size and background come from that document&apos;s published rule. The authority still makes the decision.
              </p>
            </div>
          </div>
        </div>

        {/* ── the four steps ── */}
        <div className="rf-flow-steps">
          {FLOW_STEPS.map(({ n, title, desc }) => (
            <div key={title}>
              <span className="rf-flow-no">{n}</span>
              <div>
                <h4>{title}</h4>
                <p>{desc}</p>
              </div>
              {n < FLOW_STEPS.length && <span className="rf-from-lg rf-flow-next">›</span>}
            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
