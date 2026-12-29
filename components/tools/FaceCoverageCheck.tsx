"use client";

import * as React from "react";
import { Loader2, ScanFace } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ToolSource } from "./ImageToolShell";
import {
  closerCropTarget,
  coveragePercent as pct,
  faceReceiptCheck,
  headCoverage,
  headInCrop,
  planCloserCrop,
  type CropRect,
  type FaceCoverageRule,
  type FaceFinding,
} from "@/lib/faceCoverage";
import { measureFace, type MeasuredFace } from "@/lib/measureFace";

/**
 * Measures how much of the photo the head fills against a published minimum
 * (UPSC: 75%, NTA: 80%) and offers a closer crop the person sees and can undo. Runs the
 * face detector the site already uses, loaded only when a photo is chosen; if
 * it can't run, the photo tool keeps working without the check.
 */

type Check = { state: "checking" } | MeasuredFace;

export function FaceCoverageCheck({
  source,
  rule,
  crop,
  onCropChange,
  onFinding,
}: {
  source: ToolSource;
  /** The published minimum and who sets it. */
  rule: FaceCoverageRule;
  crop: CropRect | null;
  onCropChange: (crop: CropRect | null) => void;
  /** The finding as a receipt line, so the result can't contradict it. */
  onFinding: (line: ReturnType<typeof faceReceiptCheck>) => void;
}) {
  const { min, authority, refusalsPublished } = rule;
  const [check, setCheck] = React.useState<Check>({ state: "checking" });

  React.useEffect(() => {
    let cancelled = false;
    setCheck({ state: "checking" });
    void measureFace(source.image, source.size).then((found) => {
      if (!cancelled) setCheck(found);
    });
    return () => {
      cancelled = true;
    };
  }, [source]);

  React.useEffect(() => {
    const finding: FaceFinding =
      check.state === "measured"
        ? {
            state: "measured",
            coverage: crop
              ? headCoverage(headInCrop(check.head, crop), crop.width, crop.height)
              : check.coverage,
            cut: check.cut && !crop,
            faces: check.faces,
          }
        : check;
    onFinding(faceReceiptCheck(finding, min));
  }, [check, crop, min, onFinding]);

  const box = "rounded-lg border border-hairline bg-card p-4 text-sm leading-relaxed";
  // While it checks, the box holds the height of the usual finding (its
  // sentence and a button row), so nothing below moves when it lands, about a
  // second after the photo on a phone (0.04-0.07 layout shift on UPSC, 12 Dec 2026).
  const buttonRow = <div aria-hidden className="h-8" />;

  if (check.state === "checking") {
    return (
      <div className={`${box} space-y-2`} role="status">
        <div className="grid">
          <p className="col-start-1 row-start-1 flex items-start gap-2 text-muted-foreground">
            <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" strokeWidth={1.75} />
            <span>Checking how much of the photo your face fills…</span>
          </p>
          <p aria-hidden className="invisible col-start-1 row-start-1 flex items-start gap-2">
            <span className="h-4 w-4 shrink-0" />
            <span>
              Your face fills about <strong className="font-semibold">00%</strong> of the photo. {authority} asks
              for {pct(min)} or more.
            </span>
          </p>
        </div>
        {buttonRow}
      </div>
    );
  }
  if (check.state === "unavailable") {
    return (
      <p className={`${box} text-muted-foreground`} role="status">
        We couldn&apos;t check the face size on this device. You can still resize the photo; make sure
        your face fills most of it, with both ears showing.
      </p>
    );
  }
  if (check.state === "noFace") {
    return (
      <p className={`${box} text-ink`} role="status">
        We couldn&apos;t find a face in this photo
        {refusalsPublished && `, and ${authority}'s form refuses photos where it can't detect one`}. Use a front-facing photo with both ears showing and no dark glasses.
      </p>
    );
  }

  const { head, coverage, cut, faces } = check;
  const plan = crop ? null : planCloserCrop(head, source.size.width, source.size.height, closerCropTarget(min));
  const afterCrop = crop ? headCoverage(headInCrop(head, crop), crop.width, crop.height) : null;
  const shown = afterCrop ?? coverage;
  const meets = shown >= min;
  const saysMore = faces > 1 || (cut && !crop) || (!meets && !cut) || !!crop;

  return (
    <div className={`${box} space-y-2`} role="status">
      <p className="flex items-start gap-2 text-ink">
        <ScanFace className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={1.75} />
        <span>
          {crop ? "Cropped closer: your face now fills about " : "Your face fills about "}
          <strong className="font-semibold">{pct(shown)}</strong> of the photo.{" "}
          {authority} asks for {pct(min)} or more.
        </span>
      </p>
      {faces > 1 && (
        <p className="text-muted-foreground">
          More than one face is in the photo. Use a photo of just you.
        </p>
      )}
      {cut && !crop && (
        <p className="text-muted-foreground">
          Your head looks cut off at the side of the photo.{" "}
          {refusalsPublished
            ? `${authority} refuses photos where the face is too close — use one that shows your whole head and both ears.`
            : "Use one that shows your whole head and both ears."}
        </p>
      )}
      {!meets && !cut && plan && (
        <Button variant="outline" size="sm" onClick={() => onCropChange(plan)}>
          Crop closer
        </Button>
      )}
      {!meets && !cut && !plan && !crop && (
        <p className="text-muted-foreground">
          This photo can&apos;t be cropped closer without cutting your head. Take one with the camera
          closer to your face.
        </p>
      )}
      {crop && (
        <div className="space-y-2">
          <p className="text-muted-foreground">
            Check the preview: your whole head, chin and both ears must still show.
          </p>
          <Button variant="ghost" size="sm" onClick={() => onCropChange(null)}>
            Undo crop
          </Button>
        </div>
      )}
      {!saysMore && buttonRow}
    </div>
  );
}
