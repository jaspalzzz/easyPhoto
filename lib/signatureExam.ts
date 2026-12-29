import type { InkColour } from "@/lib/inkColour";
import type { PortalSpec } from "@/lib/portalPresets";
import { kbCapBytes, kbFloorBytes } from "@/lib/utils";

/**
 * What an exam publishes for the signature that a finished file does not meet,
 * in words ("140 × 60 px, 10 to 20 KB"), or null when it meets all of it. The
 * visitor may have moved a size or picked PNG after choosing the exam.
 */
export function outsideExam(
  file: { bytes: number; w: number; h: number; format: "jpeg" | "png" },
  exam: Pick<PortalSpec, "sigLimitKb" | "sigMinKb" | "sigWidthPx" | "sigHeightPx" | "sigSidePx" | "sigFormat">,
): string | null {
  const { sigLimitKb: most, sigMinKb: least, sigWidthPx: width, sigHeightPx: height, sigSidePx: sides, sigFormat } = exam;
  const needs: string[] = [];
  if (width && height && (file.w !== width || file.h !== height)) needs.push(`${width} × ${height} px`);
  if (sides && (Math.min(file.w, file.h) < sides.min || Math.max(file.w, file.h) > sides.max)) {
    needs.push(`${sides.min} to ${sides.max} px on each side`);
  }
  if (most && (file.bytes > kbCapBytes(most) || (least && file.bytes < kbFloorBytes(least)))) {
    needs.push(least ? `${least} to ${most} KB` : `${most} KB or less`);
  }
  const wanted = file.format === "png" ? /\bPNG\b/i : /\bJPE?G\b/i;
  if (sigFormat && !wanted.test(sigFormat)) needs.push(file.format === "png" ? "JPG" : "PNG");
  return needs.length ? needs.join(", ") : null;
}

/** The ink an exam allows, from its own words (`signatureInk`); null when it doesn't say. */
export function allowedInk(signatureInk: string | undefined): InkColour[] | null {
  const allowed = (["black", "blue"] as const).filter((c) => new RegExp(`\\b${c}\\b`, "i").test(signatureInk ?? ""));
  return allowed.length ? allowed : null;
}
