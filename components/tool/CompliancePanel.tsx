"use client";

import { CheckCircle2, AlertTriangle, Info, Camera } from "lucide-react";
import type { CountrySpec } from "@/lib/countrySpecs";
import { DEFAULT_MAX_UPSCALE, isPrintSizeNote, needsNewPhoto, type CropResult } from "@/lib/headPositioning";
import { cn } from "@/lib/utils";

interface CompliancePanelProps {
  spec: CountrySpec;
  result: CropResult;
  /** The cut-out failed: the photo keeps its background, and the top of the head is a guess. */
  backgroundKept?: boolean;
}

/** The background a form needs, without the note on where the rule comes from. */
export const neededBackground = (spec: CountrySpec) => spec.background.description.replace(/ \([^)]*\)/, "");

/**
 * What was measured, as a pass/warn checklist. What is wrong with the photo is said by
 * PhotoWarnings, above Download; this list stands below it.
 */
export function CompliancePanel({ spec, result, backgroundKept = false }: CompliancePanelProps) {
  const { achieved } = result;
  // ExportPanel says it beside the print file: it is no fault of the photo.
  const warnings = result.warnings.filter((w) => !isPrintSizeNote(w));
  const band = spec.headPercentOfFrame;
  const headInBand =
    !band ||
    (achieved.headPercentOfFrame >= band.min &&
      achieved.headPercentOfFrame <= band.max);

  return (
    <div className="space-y-3.5">
      <h3 className="eyebrow">{spec.informal ? "Photo check" : "Pre-submission photo check"}</h3>

      <ul className="space-y-2 text-sm">
        {backgroundKept ? (
          <CheckItem ok={false}>Head height not measured</CheckItem>
        ) : (
          <CheckItem ok={headInBand}>
            Head height{" "}
            <span className="font-mono text-[14px]">
              {achieved.headPercentOfFrame}%
            </span>{" "}
            of frame
            {band && (
              <span className="text-muted-foreground">
                {" "}
                (target {band.min}–{band.max}%)
              </span>
            )}
          </CheckItem>
        )}

        <CheckItem ok={achieved.upscale <= DEFAULT_MAX_UPSCALE}>
          Source resolution{" "}
          <span className="text-muted-foreground">
            ({achieved.upscale <= 1 ? "downscaled" : `${achieved.upscale}× scale`})
          </span>
        </CheckItem>

        {backgroundKept ? (
          <CheckItem ok={false}>
            Background not changed <span className="text-muted-foreground">(needed: {neededBackground(spec)})</span>
          </CheckItem>
        ) : (
          <CheckItem ok>
            Background: <span className="text-muted-foreground">{neededBackground(spec)}</span>
            {/* Round and after the words: in front of them it looked like an empty tick box. */}
            <span
              className="ml-1.5 inline-block h-3 w-3 rounded-full border border-hairline-strong align-[-1px]"
              style={{ backgroundColor: spec.background.hex }}
              aria-hidden
            />
          </CheckItem>
        )}
      </ul>

      {warnings.length === 0 && !backgroundKept && (
        <p className="flex items-center gap-2 border-l-2 border-success bg-success-soft py-2 pl-3 pr-2 text-xs text-success">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          Head size, framing and resolution look good.
        </p>
      )}

      {!spec.informal && (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-ink-faint">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Automated checks cannot assess every visual requirement or predict an
          authority&apos;s decision. Review the current application instructions before submitting.
        </p>
      )}
    </div>
  );
}

/**
 * What the crop and the photo checks found wrong, above Download, where a phone opens.
 * Nothing when all is well. The sentences come from computeCrop() and lib/makerChecks.ts.
 */
export function PhotoWarnings({ result }: { result: CropResult }) {
  const warnings = result.warnings.filter((w) => !isPrintSizeNote(w));
  const retake = warnings.filter(needsNewPhoto);
  // The retake box already says those; listing them again would repeat them.
  const otherWarnings = warnings.filter((w) => !needsNewPhoto(w));
  if (warnings.length === 0) return null;

  return (
    <div className="space-y-3.5">
      {retake.length > 0 && (
        <div className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-xs leading-relaxed text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Camera className="h-3.5 w-3.5" /> Retake recommended
          </span>
          {retake.map((w) => (
            <p key={w} className="mt-0.5">{w}</p>
          ))}
        </div>
      )}

      {otherWarnings.length > 0 && (
        <div className="space-y-1.5 border-l-2 border-amber-400 bg-amber-50/60 py-2 pl-3 pr-2 dark:bg-amber-950/30">
          {otherWarnings.map((w, i) => (
            <p key={i} className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function CheckItem({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      {ok ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
      ) : (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      )}
      <span className={cn(!ok && "text-amber-900 dark:text-amber-200")}>{children}</span>
    </li>
  );
}
