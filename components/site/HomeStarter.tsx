"use client";

import * as React from "react";
import Link from "next/link";
import { Uploader } from "@/components/tool/Uploader";
import { useGoOn } from "@/components/site/useGoOn";
import { setWorkflowPayload } from "@/lib/workflowHandoff";
import { track } from "@/lib/analytics";

/**
 * Homepage "start here" card — upload-first, exam-led.
 *
 * The old hero led with a search box, so a visitor who arrived on "photo resize
 * 20kb" had to read, search, tap, then upload. Competitors are one tap. This
 * card puts the drop zone above the fold and routes the dropped file straight
 * into the KB resizer via the existing cross-tool handoff (setWorkflowPayload →
 * the destination's ImageToolShell consumes it on mount), so the file is only
 * chosen once.
 *
 * Exams are handled as one-tap chips rather than drop targets: an exam page now
 * renders its resizer directly under the spec (see the exam template reorder),
 * so "tap SSC → drop on a tool that's already on screen" is one honest step.
 * The KB resizer is the only guaranteed single-shell handoff target, so it is
 * the only destination the drop zone itself feeds.
 */

const EXAM_CHIPS: { label: string; href: string; exam: string }[] = [
  { label: "SSC", href: "/exam-requirements/ssc/#resizer", exam: "ssc" },
  { label: "UPSC", href: "/exam-requirements/upsc/#resizer", exam: "upsc" },
  { label: "Voter ID", href: "/exam-requirements/voter-id/#resizer", exam: "voter-id" },
  { label: "RRB / Railway", href: "/exam-requirements/rrb/#resizer", exam: "rrb" },
  { label: "IBPS / SBI", href: "/exam-requirements/ibps/#resizer", exam: "ibps" },
  { label: "PAN card", href: "/exam-requirements/pan/#resizer", exam: "pan" },
];

const OTHER_CHIPS: { label: string; href: string }[] = [
  { label: "Passport photo", href: "/passport-photo/" },
  { label: "Sign on a photo", href: "/tools/sign-image/" },
];

export function HomeStarter({ art }: {
  /** Drawing in the upload box, drawn by the server page. */
  art: React.ReactNode;
}) {
  const { goOn, going, failed } = useGoOn();

  const start = (file: File) =>
    void goOn("/tools/resize-kb/", () => {
      // Hand the file to the KB resizer; its ImageToolShell auto-loads it.
      setWorkflowPayload(file, file.name, { kind: "image" });
      track({ name: "tool_start", tool: "resize-kb" });
    });

  return (
    <div className="rf-tray">
      <div className="rf-tray-drop">
        <div className="rf-tray-head">
          <p className="rf-step-title">
            <span className="rf-step-no">01</span> Drop your photo
          </p>
          <p>
            We resize it to an exact KB size in your browser — nothing is uploaded.
          </p>
        </div>
        <Uploader
          onFile={start}
          allowCamera
          variant="hero"
          art={art}
          hint="JPG, PNG or HEIC — a clear, front-facing photo works best"
        />
        {going && !failed && <p role="status" className="mt-2.5 text-center text-sm">Opening your photo…</p>}
        {failed && <div className="rf-tray-sheet rf-tray-note">{failed}</div>}
      </div>

      <div className="rf-tray-pick">
        <p className="rf-step-title">
          <span className="rf-step-no">02</span> Or pick your exam / document
        </p>
        <div className="rf-chips rf-picks">
          {EXAM_CHIPS.map((c) => (
            <Link
              key={c.exam}
              href={c.href}
              onClick={() => track({ name: "exam_select", exam: c.exam })}
            >
              {c.label}
            </Link>
          ))}
          {OTHER_CHIPS.map((c) => (
            <Link key={c.href} href={c.href}>
              {c.label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
