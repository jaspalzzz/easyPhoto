/**
 * What the Exam Kit makes for one form, and what it says about the files. Plain facts
 * only: the photo and signature are made in lib/examPackageMake.ts, loaded with a file.
 */
import { matchesAspectRatio, withinSides } from "@/lib/imaging";
import type { ReceiptCheck } from "@/components/site/ComplianceReceipt";
import type { ExamFile, FaceInCut } from "@/lib/examFiles";
import { faceReceiptCheck, type CropRect, type FaceFinding } from "@/lib/faceCoverage";
import { displayFileFormatBundle } from "@/lib/fileFormats";
import type { InkColour } from "@/lib/inkColour";
import { PORTAL_PRESETS, type PortalAltRoute, type PortalSpec, type SpecSource } from "@/lib/portalPresets";
import { allowedInk } from "@/lib/signatureExam";
import { photoDimsPx, sigDimsPx } from "@/lib/specRegistry";
import type { QuarterTurns } from "@/lib/turnImage";
import { formatKb, kbCapBytes, kbFloorBytes } from "@/lib/utils";

export type KitKind = "photo" | "signature";

/** The rules the files are made to: an exam's own, or those of its second route. */
export interface KitForm {
  id: string;
  /** With the figures of the route in use. */
  spec: PortalSpec;
  /** "PAN Card": what the exam is called in a sentence. */
  shortName: string;
  /** The name, with the route when there are two: "PAN Card (Protean)". */
  title: string;
  /** Both routes, when the exam has two. */
  route?: PortalAltRoute;
  onAltRoute: boolean;
  /** The form captures the photo itself, so the signature is the only file it needs. */
  livePhoto: boolean;
  needsSignature: boolean;
  /** The photo must carry the name and date (TNPSC, Kerala PSC, APPSC). Not a slate, which is held in the photo. */
  needsNameDate: boolean;
  signatureDpi?: number;
  /** The route takes a black-and-white signature. */
  blackInk: boolean;
  source?: SpecSource;
}

export function kitForm(id: string, useAltRoute = false): KitForm | undefined {
  const own = PORTAL_PRESETS[id];
  if (!own) return undefined;
  const { altRoute } = own;
  const alt = useAltRoute ? altRoute : undefined;
  const spec: PortalSpec = alt
    ? {
        ...own,
        photoLimitKb: alt.photo.limitKb,
        photoMinKb: undefined,
        photoWidthPx: alt.photo.widthPx,
        photoHeightPx: alt.photo.heightPx,
        photoAspectRatio: alt.photo.widthPx / alt.photo.heightPx,
        dpi: alt.photo.dpi,
        sigLimitKb: alt.signature.limitKb,
        sigMinKb: undefined,
        // This route publishes no size for the signature.
        sigWidthPx: undefined,
        sigHeightPx: undefined,
        sigAspectRatio: undefined,
      }
    : own;
  const shortName = own.name.split(" (")[0];
  return {
    id,
    spec,
    shortName,
    title: altRoute ? `${shortName} (${alt ? altRoute.label : altRoute.primaryLabel})` : own.name,
    route: altRoute,
    onAltRoute: !!alt,
    livePhoto: own.isLiveCapture === true,
    needsSignature: !!own.sigLimitKb,
    needsNameDate: !!own.requiresNameDate && !own.requiresSlateNameDate,
    signatureDpi: alt?.signature.dpi ?? own.dpi,
    blackInk: !!alt,
    source: alt ? alt.source : own.source,
  };
}

/** The shape a form sets for the photo, width ÷ height. */
export const photoShape = ({ photoWidthPx: w, photoHeightPx: h, photoAspectRatio }: PortalSpec) =>
  w && h ? w / h : photoAspectRatio;

const kbText = (max: number, min?: number) => (min ? `${min}–${max} KB` : `≤ ${max} KB`);
export const photoKbText = (s: PortalSpec) => kbText(s.photoLimitKb, s.photoMinKb);
export const sigKbText = (s: PortalSpec) => (s.sigLimitKb ? kbText(s.sigLimitKb, s.sigMinKb) : null);

/** What the visitor chose, and how it is to be used. */
export interface KitUpload {
  file: File;
  /** The file, opened. */
  picture?: { image: HTMLImageElement; size: { width: number; height: number } };
  turns: QuarterTurns;
  /** Chosen in the crop box, in the turned picture's pixels. */
  crop: CropRect | null;
  /** The signature tool that sent it saw something besides the signature in it. */
  strayMarks?: boolean;
}

/** A finished photo or signature, and how it was made. */
export interface KitFile extends ExamFile {
  kind: KitKind;
  bytes: number;
  from: KitUpload & Required<Pick<KitUpload, "picture">>;
  /** The part of the turned picture that is in the file; null for all of it. */
  cut: CropRect | null;
  /** For a photo that was cut. "chosen": by the visitor. "late": found after the cut, see `lateCrop`. */
  face?: FaceInCut | "chosen" | "late";
  lateCrop?: CropRect;
}

export interface KitAsset extends KitFile {
  url: string;
}

/** The name the authority asks for (UPSC: photo.jpg), or our own. */
export const kitFileName = ({ id, spec }: KitForm, asset: Pick<KitFile, "kind" | "format">) =>
  `${(asset.kind === "photo" ? spec.photoFileName : spec.sigFileName) ?? `${id}-${asset.kind}`}.${asset.format}`;

/** The ink the exam asks for, when the signature isn't clearly in it. */
export function inkAdvice(spec: PortalSpec, signature: ExamFile): { asks: InkColour[]; looks: InkColour | null } | null {
  const asks = signature.looksLikePhoto ? null : allowedInk(spec.signatureInk);
  const looks = signature.inkColour ?? null;
  return asks && !(looks && asks.includes(looks)) ? { asks, looks } : null;
}

/** The signature may lie on its side, and the visitor hasn't turned it. */
export const maybeSideways = (signature: KitFile) =>
  !!signature.sideways && !signature.looksLikePhoto && signature.from.turns === 0;

/** Made by Photo with Name & Date, which saves under this name. */
export const hasNameDate = ({ from }: Pick<KitFile, "from">) => /^photo-with-name-date\b/i.test(from.file.name);

/** Something about the finished photo has to be looked at before going on. `face`: in it, where the form sets its size. */
export const photoNeedsLook = ({ spec, needsNameDate }: KitForm, photo: KitFile, face?: FaceFinding | null) =>
  !photo.compliant ||
  (!!spec.faceCoverage &&
    !!face &&
    (face.state === "checking" || faceReceiptCheck(face, spec.faceCoverage.min).ok === false)) ||
  photo.face === "missing" ||
  photo.face === "unchecked" ||
  photo.face === "late" ||
  (needsNameDate && !hasNameDate(photo));

/** Nobody but the visitor can tell, so a photo for these forms never gets a clean pass. */
export const NAME_DATE_CHECK: ReceiptCheck = { label: "Name and date", value: "not checked", ok: null };

const sizeRow = (label: string, bytes: number, max: number, min?: number): ReceiptCheck => ({
  label,
  value: `${formatKb(bytes)} (needs ${kbText(max, min)})`,
  ok: bytes <= kbCapBytes(max) && (!min || bytes >= kbFloorBytes(min)),
});

const sidesRow = (label: string, file: ExamFile, sides: { min: number; max: number }): ReceiptCheck => ({
  label,
  value: `${file.width}×${file.height}px (needs each side ${sides.min}–${sides.max} px)`,
  ok: withinSides(file.width, file.height, sides),
});

/** Every rule that can be measured, for the files there are. */
export function kitChecks(
  { spec, livePhoto, needsNameDate }: KitForm,
  { photo, signature, face, background }: {
    photo: KitFile | null;
    signature: KitFile | null;
    face: FaceFinding;
    /** For a form that names a background. */
    background: ReceiptCheck | null;
  },
): ReceiptCheck[] {
  const checks: ReceiptCheck[] = [];
  // Where the form takes the photo itself, there is no published size to hold a spare one to.
  if (photo && !livePhoto) {
    checks.push(sizeRow("Photo size", photo.bytes, spec.photoLimitKb, spec.photoMinKb));
    if (spec.photoWidthPx && spec.photoHeightPx) {
      checks.push({
        label: "Photo dimensions",
        value: `${photo.width}×${photo.height}px (needs ${photoDimsPx(spec)})`,
        ok: photo.width === spec.photoWidthPx && photo.height === spec.photoHeightPx,
      });
    } else if (spec.photoAspectRatio) {
      checks.push({
        label: "Photo aspect ratio",
        value: `${photo.width}×${photo.height}px (width ÷ height ${spec.photoAspectRatio.toFixed(3)})`,
        ok: matchesAspectRatio(photo.width, photo.height, spec.photoAspectRatio),
      });
    }
    if (spec.photoSidePx) checks.push(sidesRow("Photo dimensions", photo, spec.photoSidePx));
    if (spec.faceCoverage) checks.push(faceReceiptCheck(face, spec.faceCoverage.min));
    if (photo.face === "missing") checks.push({ label: "Face", value: "no single face found", ok: false });
    if (photo.face === "unchecked" || photo.face === "late") checks.push({ label: "Face", value: "not checked", ok: null });
    if (background) checks.push(background);
    if (needsNameDate) checks.push(NAME_DATE_CHECK);
  }
  if (signature && spec.sigLimitKb) {
    checks.push(sizeRow("Signature size", signature.bytes, spec.sigLimitKb, spec.sigMinKb));
    if (spec.sigWidthPx && spec.sigHeightPx) {
      checks.push({
        label: "Signature dimensions",
        value: `${signature.width}×${signature.height}px (needs ${sigDimsPx(spec)})`,
        ok: signature.width === spec.sigWidthPx && signature.height === spec.sigHeightPx,
      });
    }
    if (spec.sigSidePx) checks.push(sidesRow("Signature dimensions", signature, spec.sigSidePx));
    if (signature.stacked !== undefined && spec.sigCopies) {
      checks.push({
        label: "Signatures on the image",
        value: `${signature.stacked} found (needs ${spec.sigCopies}, one below another)`,
        ok: signature.stacked === spec.sigCopies,
      });
    }
    const ink = inkAdvice(spec, signature);
    if (ink?.looks) {
      checks.push({
        label: "Signature ink",
        value: `looks ${ink.looks} (needs ${[...ink.asks].reverse().join(" or ")})`,
        ok: false,
      });
    }
    if (signature.looksLikePhoto) checks.push({ label: "Signature", value: "looks like a photo", ok: false });
    else if (maybeSideways(signature)) checks.push({ label: "Signature", value: "may be sideways", ok: false });
    else if (signature.strayMarks) checks.push({ label: "Signature", value: "other marks in the picture", ok: false });
  }
  const formats = [photo, signature].flatMap((file) => (file ? [file.format] : []));
  checks.push({ label: "Format", value: displayFileFormatBundle(formats), ok: true });
  return checks;
}

/** Goes in the ZIP: what each file is, and the rules it was sized to. */
export function kitReadme(form: KitForm, photo: KitFile | null, signature: KitFile | null): string {
  const { spec, livePhoto, needsNameDate, title, source } = form;
  const line = (file: KitFile, note = "") =>
    `  • ${kitFileName(form, file)} — ${file.width}x${file.height}px, ${formatKb(file.bytes)}${note}`;
  return [
    `${title} — application photo & signature kit`,
    `Generated free at easyphoto.in — nothing was uploaded; everything was`,
    `processed in your browser.`,
    ``,
    `Files in this kit:`,
    photo && line(photo, livePhoto ? " (spare copy; this exam takes the photo live in the form)" : ""),
    signature && line(signature),
    ``,
    `Spec this kit was sized to:`,
    !livePhoto && `  • Photo limit: ${photoKbText(spec)}`,
    spec.sigLimitKb && `  • Signature limit: ${sigKbText(spec)}`,
    source?.url && `  • Official source: ${source.url}`,
    ``,
    `Always confirm against the official portal before you submit.`,
    livePhoto &&
      `IMPORTANT: this exam's form takes your photo live through the camera. Upload this spare photo only if your form shows a photo-upload field.`,
    needsNameDate &&
      `IMPORTANT: this exam requires your name and the date the photo was taken printed below the photo. Check the photo shows both before you upload it.`,
  ]
    .filter((l) => typeof l === "string")
    .join("\n");
}
