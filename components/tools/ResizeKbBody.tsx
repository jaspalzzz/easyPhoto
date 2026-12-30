"use client";

import * as React from "react";
import { useNumericField } from "@/components/tool/useNumericField";
import { touchedSince, useShowOnce } from "@/components/tool/useShowOnce";
import { Loader2, Download, Share2, Crop, FileStack, Ruler, PenLine, ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";
import { ScanOverlay } from "@/components/site/ScanProgress";
import { CutoutDownloadWords } from "@/components/tool/CutoutProgress";
import { useMinWidth } from "@/lib/useMinWidth";
import { PreviewFrame, type ToolSource } from "./ImageToolShell";
import { OutputSizeFields } from "./OutputSizeFields";
import { useLookBehind } from "./useLookBehind";
import { CROP_H } from "./cropHeight";
import {
  cropAndResizeToExact,
  cropToAspectRatio,
  drawPart,
  imageToCanvas,
  matchesAspectRatio,
  padToExact,
  picaResizeTo,
  sideRangeScale,
} from "@/lib/imaging";
import { compressToCap, smallestScale } from "@/lib/compress";
import { originalDpi } from "@/lib/jpegDensity";
import { FIND_HEAD_TIMEOUT_MS, type Box, type CropRect, type FaceCoverageRule } from "@/lib/faceCoverage";
import { ComplianceReceipt, type ReceiptCheck } from "@/components/site/ComplianceReceipt";
import { faceReceiptCheck } from "@/lib/faceCoverage";
import { backgroundReceiptCheck } from "@/lib/compliance";
import { MAX_EDIT_SIDE_PX, coversPhoto, fitWithin, startingCrop, withWhiteBackground } from "@/lib/photoEdit";
import { cutRoundHead, findHead, type HeadSearch } from "@/lib/headBox";
import { savingData } from "@/lib/savingData";
import { EMPTY_OUTPUT_SIZE, changesShape, parseOutputSize } from "@/lib/outputSize";
import { downloadBlob, shareFile } from "@/lib/download";
import { lastSizeKb, rememberLastSize } from "@/lib/lastSize";
import { plainDigits, readKb } from "@/lib/readNumber";
import { CONNECTION_LOST, isConnectionError } from "@/lib/loadError";
import {
  CROP_BOX_FAILED,
  FACE_MAY_BE_CUT,
  FACE_NOT_CHECKED,
  faceNotFound,
  FILE_NOT_MADE,
  HEAD_DOES_NOT_FIT,
  outOfDate,
} from "@/lib/toolWords";
import { MoreOptions, ResultSpace, SimplePhoto, SimpleResultLine, SizeQuestion } from "./ResizeKbSimple";
import { formatKb, kbCapBytes, kbFloorBytes, minCapKbForFloor } from "@/lib/utils";
import { track, deviceClass } from "@/lib/analytics";
import {
  examPhotoNextAction,
  type ExamPhotoWorkflowFlags,
} from "@/lib/examWorkflow";

type FaceCheckComponent = typeof import("./FaceCoverageCheck").FaceCoverageCheck;

type CropPanelComponent = typeof import("./PhotoCropPanel").PhotoCropPanel;

/**
 * How long the head is looked for in the background, on a slow line too. A press waits
 * FIND_HEAD_TIMEOUT_MS at most; a head found after that is offered, never swapped in.
 */
const HEAD_SEARCH_LIMIT_MS = 90_000;
/** autoMake: how long the first photo waits for the head. */
const AUTO_HEAD_WAIT_MS = 20_000;

/**
 * The download row. Its scroll margins hold it below the 62 px header and
 * 160 px above the bottom of the screen: the anchor ad (about 110 px) plus
 * the 48 px kept clear between an ad and a tool's controls.
 */
const DOWNLOAD_ROW = "flex scroll-mb-40 scroll-mt-20 flex-wrap items-center gap-3";

/** The two scroll margins of DOWNLOAD_ROW, together: 80 px above, 160 px below. */
const READY_MARGINS_PX = 240;

/** Brings a new error clear of the header and the anchor ad (same margins as DOWNLOAD_ROW). */
const revealNote = (note: HTMLElement | null) => note?.scrollIntoView({ block: "nearest" });

/** The rules for a picture kept whole: none. */
const KEPT_WHOLE: Partial<ResizeKbBodyProps> = {};

/** Wider than this, width to height, a picture on a photo's page may be a card or a letter. */
const DOCUMENT_ASPECT = 1.2;
/**
 * How much of the picture's height the head takes when it is printed on a card. Made-up
 * cards measured 0.19 to 0.32 and people sitting in sideways photos 0.25 to 0.31, so the
 * larger ones count only when the picture itself is as wide as a card (85.6 × 54 mm, 1.59).
 */
const DOCUMENT_HEAD_SHARE = 0.25;
const CARD_HEAD_SHARE = 0.35;
const isCardShape = (aspect: number) => aspect > 1.52 && aspect < 1.7;

/** What is said about the face beside a finished file. */
const FACE_DOUBT = {
  missing: faceNotFound(),
  cut: HEAD_DOES_NOT_FIT,
  unknown: FACE_NOT_CHECKED,
  late: FACE_MAY_BE_CUT,
} as const;

/** Whether a crop has the whole head inside, with some room above it. */
const holdsHead = (crop: CropRect, head: Box) =>
  head.left >= crop.x &&
  head.right <= crop.x + crop.width &&
  head.bottom <= crop.y + crop.height &&
  head.top >= crop.y + crop.height * 0.04;

/** Longest side of an edited photo's on-screen preview. */
const EDIT_PREVIEW_PX = 1000;


/**
 * One-tap targets on the standalone resizer: the limits forms print most
 * often, and the ones searchers type ("resize photo to 20 kb" … "200 kb").
 */
export const QUICK_SIZES_KB = [20, 50, 100, 200] as const;

/**
 * The optional "Minimum (KB)" box on the standalone resizer, for forms that
 * give a range ("20 KB to 50 KB"). Empty means no minimum. The target must
 * leave room for the minimum when 1 KB is counted as 1024 bytes (see
 * minCapKbForFloor), or no file could satisfy both.
 */
export function parseMinKb(text: string, targetKb: number): { minKb: number | null; error: string | null } {
  const raw = plainDigits(text).trim();
  if (!raw) return { minKb: null, error: null };
  if (!/^\d{1,5}$/.test(raw) || Number(raw) < 1) {
    return { minKb: null, error: "Type the minimum as a whole number of KB, or leave it empty." };
  }
  const minKb = Number(raw);
  const lowestTarget = minCapKbForFloor(minKb);
  if (targetKb < lowestTarget) {
    return { minKb: null, error: `For a ${minKb} KB minimum, set the target to ${lowestTarget} KB or more.` };
  }
  return { minKb, error: null };
}

/** What the visitor asked for, for a tool that starts again with the same photo. */
export interface KeptChoices {
  kb: number;
  min: string;
  /** autoMake: they stopped the white background, or went back to their own. */
  ownBackground: boolean;
}

export interface ResizeKbBodyProps {
  source: ToolSource;
  defaultKb: number;
  toolName: string;
  /** Published portal output dimensions. When present, the export is exact. */
  requiredWidth?: number;
  requiredHeight?: number;
  /** Published width/height ratio when the portal does not publish fixed pixels. */
  requiredAspectRatio?: number;
  /** Published pixel range per side (OCI: 200–900) when there's no exact size. */
  sidePx?: { min: number; max: number };
  /** Published minimum share of the photo the head must fill (UPSC: 75%). */
  faceCoverage?: FaceCoverageRule;
  /** File name the authority asks for, without ".jpg" (UPSC: "photo"). */
  downloadName?: string;
  /** Portal minimum file size (KB band floor) — output is padded up to it. */
  minKb?: number;
  /** Offer an optional "Minimum (KB)" box (the standalone resizer, where no portal sets one). */
  minField?: boolean;
  /** Offer one-tap buttons for QUICK_SIZES_KB that compress straight away (standalone resizer). */
  quickSizes?: boolean;
  /**
   * The standalone resizer's layout: the photo, one question ("What size do
   * you need?") and the result together, everything else under More options.
   * Before it, the chosen photo sat 984 px down a 390 × 844 phone, under ten
   * buttons and boxes (27 Dec 2026).
   */
  simple?: boolean;
  /** Offer an optional width, height and DPI (standalone resizer). */
  sizeOptions?: boolean;
  /**
   * Offer "Adjust crop" and "Make background white" (see PortalSpec.photoEdit).
   * The crop keeps the form's shape; with no shape set, it is any shape and
   * the photo starts whole.
   */
  photoEdit?: boolean;
  /**
   * For a form that sets the photo's shape: show the cut and offer "Adjust crop",
   * and move the cut so that the whole head is inside. A tall photo cut from near
   * its middle lost the forehead (IBPS, OCI and PAN pages, 29 Dec 2026).
   */
  cropToFit?: boolean;
  /**
   * With photoEdit: start from a head-and-shoulders crop when a face is found,
   * and say on the result when it wasn't, or when the background is unchanged.
   */
  frameHead?: boolean;
  /** With frameHead: what the form says about the background. */
  backgroundNote?: string;
  /**
   * With frameHead: make the photo without a tap. Frame the head and make the
   * photo at once; then make the background white (unless the phone is saving
   * data) and the photo again, in place. Again after each crop or background
   * change. A photo made this way doesn't scroll the page or take focus.
   */
  autoMake?: boolean;
  /** The main button's words. */
  actionLabel?: string;
  /**
   * Extra content under the download, given the photo before its KB limit (a print sheet),
   * and whether the visitor set its crop.
   */
  afterDownload?: (photo: HTMLCanvasElement, cropped: boolean) => React.ReactNode;
  /** With autoMake: what a look at the photo itself found, for the receipt and beside Download. */
  photoLook?: {
    line: ReceiptCheck;
    note?: React.ReactNode;
    /** Read when the tool starts, and kept up to date from then on. Here and not a prop of its
        own: a new one would add to the first load of every exam page. */
    kept?: React.RefObject<KeptChoices | null>;
  };
  /** Suggested next tools, instead of the standard ones. */
  nextSteps?: React.ComponentProps<typeof WorkflowNextSteps>["steps"];
  /** Portal-mandated scan DPI, written into the JPEG's JFIF header. */
  densityDpi?: number;
  /** Named requirement for the compliance receipt, e.g. "SSC (Staff Selection Commission)". */
  requirementLabel?: string;
  /** Registry-derived routing for an embedded exam photo result. */
  examWorkflow?: ExamPhotoWorkflowFlags;
  /** The size last asked for on this page or in its link: it starts chosen. */
  lastUsed?: { kb: number; min: string };
  /** Hears the size of each file made, so the next photo starts from it. */
  onUsed?: (used: { kb: number; min: string }) => void;
  /** Opens this exam's signature step, when it asks for one: offered once the photo is made, and given it. */
  onSignature?: (photo: Blob) => void;
  /** No next-step card: it would lead to a tool set to other sizes. */
  hideNextSteps?: boolean;
  /** Reports the currently-loaded source up to a parent that embeds this tool
   *  inline (e.g. a photo/signature tab switcher) so it can hand the same
   *  file to a sibling tool instead of losing it on switch. */
  onSourceChange?: (source: ToolSource | null) => void;
}

/** One-tap buttons that compress straight to a common limit. */
export function QuickSizes({ busy, onPick }: { busy: boolean; onPick: (kb: number) => void }) {
  return (
    <div role="group" aria-label="Compress to a common size" className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">Common sizes:</span>
      {QUICK_SIZES_KB.map((kb) => (
        <Button
          key={kb}
          type="button"
          variant="outline"
          size="sm"
          className="h-11 min-w-[4.5rem] font-mono"
          disabled={busy}
          onClick={() => onPick(kb)}
        >
          {kb} KB
        </Button>
      ))}
    </div>
  );
}

/** What the KB resizer shows once a photo is in. Loaded by ResizeKbTool. */
export function ResizeKbBody({ source, defaultKb, toolName, downloadName, minField, quickSizes, simple, sizeOptions, photoEdit: editsPhoto, cropToFit, backgroundNote, autoMake, actionLabel, afterDownload, photoLook, nextSteps, hideNextSteps: noNextSteps, lastUsed, onUsed, onSignature, onSourceChange, ...form }: ResizeKbBodyProps) {
  React.useEffect(() => {
    onSourceChange?.(source);
    return () => onSourceChange?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  // An ID card or other document picked on a photo's page, kept whole at the visitor's
  // request: only the KB limit applies, none of the form's rules for a photo.
  const [documentFor, setDocumentFor] = React.useState<ToolSource | null>(null);
  const asDocument = documentFor === source;
  const { requiredWidth, requiredHeight, requiredAspectRatio, sidePx, faceCoverage, minKb, frameHead, densityDpi, requirementLabel, examWorkflow } = asDocument ? KEPT_WHOLE : form;
  const offerWhite = editsPhoto && !asDocument;
  // The next steps are a photo's.
  const hideNextSteps = noNextSteps || asDocument;
  // The form pages: the form has already answered every question, so its size and
  // the button come right under the photo, and the crop and background after them.
  // With autoMake the photo is made without a press, so Download comes there instead.
  const buttonFirst = !simple && !autoMake;
  const kept = photoLook?.kept;
  const [start] = React.useState(() => lastUsed ?? kept?.current);
  const [targetKb, setTargetKb] = React.useState(start?.kb ?? defaultKb);
  // Shared numeric-field behaviour: the field holds what you type (including an
  // empty string) and only clamps on blur, so a target whose first digit is
  // below the floor stays typeable. See components/tool/useNumericField.
  const photoEdit = offerWhite || cropToFit;
  // Lowest target: above a portal floor far enough that the padded file still
  // fits the cap when 1 KB is counted as 1000 bytes (IBPS 20 KB floor → 21).
  const minTarget = minKb ? minCapKbForFloor(minKb) : 5;
  const targetId = React.useId();
  // Not beside a size that is chosen already, by the link or by the photo before. Read once,
  // with the photo: it stays while the size is made, so nothing moves under the finger.
  const [lastTime] = React.useState(() => (simple && !lastUsed ? lastSizeKb() : null));
  // What the user typed in the optional Minimum box, or as the lower end of a range
  // ("20-50") in the target box.
  const [minText, setMinText] = React.useState(start?.min ?? "");
  // The range the minimum came from. It goes when another size is asked for: nobody who
  // typed 20-50 and then taps 20 KB still wants at least 20.
  const range = React.useRef<{ min: string; max: number } | null>(
    start?.min ? { min: start.min, max: start.kb } : null,
  );
  /** The minimum that goes with a target, `min` being the one typed with it. */
  const minimumFor = (kb: number, min?: number) => {
    let text = minText;
    if (min) {
      text = String(min);
      range.current = { min: text, max: kb };
    } else if (range.current && range.current.max !== kb) {
      if (minText === range.current.min) text = "";
      range.current = null;
    }
    if (text !== minText) setMinText(text);
    return text;
  };
  const kbField = useNumericField(targetKb, setTargetKb, {
    min: minTarget,
    kb: true,
    onRead: (read, committed) => void minimumFor(committed, read?.minKb),
  });
  const [outputSize, setOutputSize] = React.useState(EMPTY_OUTPUT_SIZE);
  const [sizeOpen, setSizeOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  // A closer crop chosen in the face-coverage check, tied to the photo it was
  // planned for so a new photo starts uncropped.
  const [cropFor, setCropFor] = React.useState<{ source: ToolSource; rect: CropRect } | null>(null);
  const editAspect = photoEdit
    ? requiredAspectRatio ?? (requiredWidth && requiredHeight ? requiredWidth / requiredHeight : undefined)
    : undefined;
  const freeCrop = !!photoEdit && !editAspect;
  // Shown before compressing, so a photo is never trimmed out of sight.
  const firstCrop = React.useMemo(
    () => (editAspect ? startingCrop(source.size, editAspect) : null),
    [editAspect, source],
  );
  const [headFor, setHeadFor] = React.useState<{ source: ToolSource; rect: CropRect } | null>(null);
  const crop =
    cropFor?.source === source ? cropFor.rect : headFor?.source === source ? headFor.rect : firstCrop;
  // A typed width and height cut the photo too. The photo stays whole on screen; the cut is
  // made with the file (run), round the head: from the middle it took off foreheads.
  const typedAspect = React.useMemo(() => {
    if (!photoEdit || editAspect || !sizeOptions || !sizeOpen || outputSize.fit !== "crop") return undefined;
    const { px, bothSides } = parseOutputSize(outputSize, source.size);
    return px && bothSides ? px.width / px.height : undefined;
  }, [photoEdit, editAspect, sizeOptions, sizeOpen, outputSize, source]);
  /** Whether that size still cuts something off the photo, or off the part kept in Adjust crop. */
  const typedCut = !!typedAspect && !!startingCrop(crop ?? source.size, typedAspect);
  const [cropping, setCropping] = React.useState(false);
  const [CropPanel, setCropPanel] = React.useState<CropPanelComponent | null>(null);
  const [cropError, setCropError] = React.useState(false);
  const loadCropPanel = React.useCallback(
    () => import("./PhotoCropPanel").then((m) => setCropPanel(() => m.PhotoCropPanel)),
    [],
  );
  // Fetched as soon as there is a photo, so the crop box opens on the tap.
  React.useEffect(() => {
    if (!photoEdit) return;
    loadCropPanel().catch((err: unknown) => {
      console.warn("[resize-kb] could not preload the crop box", err);
    });
  }, [photoEdit, loadCropPanel]);
  // Move to the head only until the person does something with the photo.
  const untouched = React.useRef(true);
  // cropToFit: the starting crop, moved only as far as the head needs.
  const keepHead = !!cropToFit && !frameHead && !!firstCrop;
  // Not for a wide size such as 140 × 60: that is a signature, and stays cut from its middle.
  /** The cut a typed size makes: round the head when there is one, else from the middle. */
  const cutToTyped = (size: { width: number; height: number }, head: Box | null): CropRect | null => {
    if (!typedAspect) return null;
    const box = startingCrop(size, typedAspect);
    return (head && cutRoundHead(head, size, typedAspect)) || (box && { ...box, y: Math.round((size.height - box.height) / 2) });
  };
  const looksForHead = (!!frameHead && !!editAspect) || keepHead || (typedCut && typedAspect! <= 1);
  /** Where the head is, for a typed size. */
  const [headAt, setHeadAt] = React.useState<{ source: ToolSource; head: Box } | null>(null);
  const typedHead = headAt?.source === source ? headAt.head : null;
  const lookedAt = React.useRef<ToolSource | null>(null);
  /**
   * "missing": looked, and found no single face. "cut": the whole head doesn't fit in the
   * shape. "unknown": couldn't look, or not in time. "late": found when the photo had been
   * made or the person had started, so the crop was left alone (lateCrop has it).
   */
  const [headSearch, setHeadSearch] = React.useState<"looking" | "framed" | "missing" | "cut" | "unknown" | "late">("looking");
  const [lateCrop, setLateCrop] = React.useState<CropRect | null>(null);
  const [smallHead, setSmallHead] = React.useState(false);
  // The photo the search last finished for, or gave up on, so a press and autoMake
  // wait for this one's.
  const [headDoneFor, setHeadDoneFor] = React.useState<ToolSource | null>(null);
  /** One more each time the search starts again: see canSearchAgain. */
  const [searches, setSearches] = React.useState(0);
  React.useEffect(() => {
    // One look is enough for every size typed.
    if (!looksForHead || (!editAspect && lookedAt.current === source)) return;
    lookedAt.current = null;
    const search = new AbortController();
    untouched.current = true;
    setHeadSearch("looking");
    setLateCrop(null);
    setSmallHead(false);
    const settle = (look: HeadSearch): typeof headSearch => {
      if (look.state === "missing") return "missing";
      if (look.state !== "found") return "unknown";
      if (!editAspect) {
        setHeadAt({ source, head: look.head });
        return "framed";
      }
      const rect = cutRoundHead(look.head, source.size, editAspect, frameHead);
      if (!rect) return frameHead ? "missing" : "cut";
      if (untouched.current) {
        setHeadFor({ source, rect });
        return "framed";
      }
      if (!frameHead && firstCrop && holdsHead(firstCrop, look.head)) return "framed";
      setLateCrop(rect);
      return "late";
    };
    void findHead(source.image, source.size, { limitMs: HEAD_SEARCH_LIMIT_MS, signal: search.signal }).then((look) => {
      if (search.signal.aborted) return;
      const { width, height } = source.size;
      const most = isCardShape(width / height) ? CARD_HEAD_SHARE : DOCUMENT_HEAD_SHARE;
      setSmallHead(look.state === "found" && look.head.bottom - look.head.top < height * most);
      lookedAt.current = source;
      setHeadSearch(settle(look));
      setHeadDoneFor(source);
    });
    return () => search.abort();
  }, [looksForHead, frameHead, editAspect, firstCrop, source, searches]);
  // Nothing to say once the head is framed, or the person chose the crop.
  const headDoubt =
    looksForHead && editAspect && cropFor?.source !== source && headSearch !== "framed" ? headSearch : null;
  const maybeDocument =
    buttonFirst && looksForHead && headDoneFor === source && cropFor?.source !== source &&
    source.size.width >= source.size.height * DOCUMENT_ASPECT &&
    (smallHead || headSearch === "missing" || headSearch === "unknown");
  // autoMake: Download and what must be known about the file. After a tap further
  // down it comes back with as much of the photo as fits, or from Download on when
  // the words alone fill a small screen.
  const readyStep = React.useRef<HTMLDivElement>(null);
  const showReady = (behavior: ScrollBehavior = "auto") => {
    const step = readyStep.current;
    if (!step) return;
    const room = window.innerHeight - READY_MARGINS_PX;
    step.scrollIntoView({ block: step.offsetHeight > room ? "start" : "end", behavior });
  };
  const cropButton = React.useRef<HTMLButtonElement>(null);
  const openCrop = () => {
    untouched.current = false;
    setCropError(false);
    setCropping(true);
    if (CropPanel) return;
    loadCropPanel().catch((err: unknown) => {
      // Weak signal, or a new release since the page opened: keep the photo.
      console.error("[resize-kb] could not load the crop box", err);
      setCropping(false);
      setCropError(true);
    });
  };
  const closeCrop = () => {
    setCropping(false);
    // Back to where the keyboard was, once the button is on the page again.
    requestAnimationFrame(() => {
      cropButton.current?.focus({ preventScroll: true });
      // autoMake makes the photo again by itself, so back to it and its Download.
      if (autoMake) showReady();
      else cropButton.current?.scrollIntoView({ block: "center" });
    });
  };
  // The crop box is taller than what it replaces, so it opened with its top
  // behind the header or off the screen (review, 11 Dec 2026).
  const cropArea = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (cropping) cropArea.current?.scrollIntoView({ block: "start" });
  }, [cropping]);
  const [whiteFor, setWhiteFor] = React.useState<{ source: ToolSource; canvas: HTMLCanvasElement } | null>(null);
  const white = whiteFor?.source === source ? whiteFor.canvas : null;
  const [whitening, setWhitening] = React.useState(false);
  const [whiteError, setWhiteError] = React.useState(false);
  const [whiteStopped, setWhiteStopped] = React.useState(false);
  // Each background run has a number; one that was cancelled is ignored.
  const whiteRun = React.useRef(0);
  React.useEffect(
    () => () => {
      whiteRun.current += 1;
      setWhitening(false);
    },
    [source],
  );
  // What a compression started now would use; one that finishes after the
  // photo or crop changed is dropped, or its file wouldn't match the receipt.
  const inputRef = React.useRef({ source, crop, white });
  React.useEffect(() => {
    inputRef.current = { source, crop, white };
  }, [source, crop, white]);
  // Loaded only for exams that publish a face-coverage rule (UPSC, NTA), so every
  // other page using this tool keeps its first-load size.
  const wantsFaceCheck = !!faceCoverage;
  // Until the check reports, the receipt says so rather than reading as a pass.
  const [faceLine, setFaceLine] = React.useState<ReceiptCheck>(() =>
    faceReceiptCheck({ state: "checking" }, 0),
  );
  const [FaceCheck, setFaceCheck] = React.useState<FaceCheckComponent | null>(null);
  React.useEffect(() => {
    if (!wantsFaceCheck) return;
    let active = true;
    import("./FaceCoverageCheck")
      .then(({ FaceCoverageCheck }) => {
        if (active) setFaceCheck(() => FaceCoverageCheck);
      })
      .catch((err: unknown) => {
        // Offline or a stale deploy: the check is optional, the resizer still works.
        console.warn("[resize-kb] could not load the face-coverage check", err);
        if (active) setFaceLine(faceReceiptCheck({ state: "unavailable" }, 0));
      });
    return () => {
      active = false;
    };
  }, [wantsFaceCheck]);
  const cropped = React.useMemo(() => {
    if (!crop && !white) return null;
    const area = crop ?? { x: 0, y: 0, ...source.size };
    // A form's shape comes with a small limit, so its crop is kept phone-sized.
    // A free crop may be for a large target: it keeps every pixel there is.
    const kept = white ? white.width / source.size.width : 1;
    const out = freeCrop
      ? { width: Math.max(1, Math.round(area.width * kept)), height: Math.max(1, Math.round(area.height * kept)) }
      : photoEdit ? fitWithin(area) : area;
    const canvas = document.createElement("canvas");
    canvas.width = out.width;
    canvas.height = out.height;
    // Crops are in the photo's own pixels; a white-background copy may be smaller.
    const k = kept;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(
        white ?? source.image,
        area.x * k, area.y * k, area.width * k, area.height * k,
        0, 0, out.width, out.height,
      );
    }
    return { canvas, url: photoEdit ? previewUrl(canvas) : canvas.toDataURL("image/jpeg", 0.9) };
  }, [crop, white, source, photoEdit, freeCrop]);
  // What the crop box shows: the whole photo, on white if that was asked for.
  const uncroppedUrl = React.useMemo(() => (white ? previewUrl(white) : source.url), [white, source]);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<{
    url: string;
    bytes: number;
    width: number;
    height: number;
    quality: number;
    scale: number;
    underCap: boolean;
    /** The cap was only met by lowering quality below the normal floor. */
    qualityReduced: boolean;
    blob: Blob;
    /** The photo before its KB limit, kept only when something needs it. */
    full?: HTMLCanvasElement;
    /** The KB target this result was produced for (so the receipt/notes don't
     *  go stale if the user edits the field without re-running). */
    target: number;
    /** The minimum this result was produced for: the portal's, or the one typed in. */
    floorKb?: number;
    /** The typed size and DPI this result was made at, and what that did to the photo. */
    typedPx?: { width: number; height: number };
    asked?: string;
    typedDpi?: number;
    dpiAssumed?: boolean;
    reshaped?: "cropped" | "padded" | null;
    /** A typed size cut the photo before its head was found. */
    fromMiddle?: boolean;
    enlarged?: boolean;
  } | null>(null);
  const asksBackground = examWorkflow?.photoBackground;
  const behind = useLookBehind(result?.blob, asksBackground);

  React.useEffect(() => {
    track({ name: "tool_start", tool: toolName, device: deviceClass() });
  }, [toolName]);

  // Phones show one preview: the result as soon as it exists, the original
  // on request (Before / After on the label line).
  const [phoneView, setPhoneView] = React.useState<"before" | "after">("after");
  // Tailwind's sm: one layout is rendered at a time, so each image is in the
  // page once (alt text stays unique for screen readers and tests).
  const smUp = useMinWidth(640);
  React.useEffect(() => {
    if (result?.url) setPhoneView("after");
  }, [result?.url]);

  // Fix 3: re-apply defaultKb when SPA navigation reuses this component instance
  const defaultShown = React.useRef(defaultKb);
  React.useEffect(() => {
    if (defaultShown.current === defaultKb) return;
    defaultShown.current = defaultKb;
    setTargetKb(defaultKb);
  }, [defaultKb]);

  // The file on screen isn't the size now asked for, so it can't be downloaded: someone
  // typed 20 after a 50 KB file and saved the 50 KB one (30 Dec 2026). Compared with the
  // file, not "was the box touched", so typing 50 again brings its Download back.
  // A range counts while it is being typed, before the box is left.
  const minWanted = minKb ?? readKb(kbField.value)?.minKb ?? (minText.trim() ? Number(plainDigits(minText)) : undefined);
  const stale = !!result && !busy && (result.target !== targetKb || result.floorKb !== minWanted);
  const remakeLabel = `Make it ${Math.max(minTarget, targetKb)} KB`;

  // Revoke the result's object URL when it's replaced or the tool unmounts,
  // so compressed-image blobs don't leak across runs / navigation.
  React.useEffect(() => {
    const url = result?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [result?.url]);

  // On a phone the result lands below the preview, out of sight: bring its
  // download button into view, and give it focus, once a tap's result is in.
  // The row's scroll margins (see DOWNLOAD_ROW) keep it clear of the header
  // and of the anchor ad at the bottom of the screen.
  const downloadRow = React.useRef<HTMLDivElement>(null);
  // Simple layout: the verdict and any warning come onto the screen with Download,
  // also when the button pressed was the one under More options, further down.
  const resultBlock = React.useRef<HTMLDivElement>(null);
  // A repeated failure remounts its message, so revealNote brings it back into view.
  const [attempt, setAttempt] = React.useState(0);
  const revealResult = React.useRef(false);
  // Where focus was when the run began; a result that lands after the
  // visitor moved on to another field doesn't take focus from it.
  const focusAtStart = React.useRef<Element | null>(null);
  React.useEffect(() => {
    if (!result || !revealResult.current) return;
    revealResult.current = false;
    const row = downloadRow.current;
    if (!row) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const behavior = still ? "auto" : "smooth";
    if (autoMake) showReady(behavior);
    else (resultBlock.current ?? row).scrollIntoView({ block: "nearest", behavior });
    const now = document.activeElement;
    if (!now || now === document.body || now === focusAtStart.current) {
      row.querySelector("button")?.focus({ preventScroll: true });
    }
  }, [result, autoMake]);

  // The photo just chosen and the size (or its button, on a form page) come onto
  // the screen together. Only as far as needed, and right after the visitor's pick.
  const [moreOpen, setMoreOpen] = React.useState(false);
  const sizeStep = React.useRef<HTMLDivElement>(null);
  const showSize = useShowOnce(sizeStep, source.pickedAt);
  React.useEffect(() => {
    if (simple || buttonFirst) showSize();
  }, [simple, buttonFirst, showSize]);
  // autoMake: the words under Download can grow while the photo is made, so it is
  // kept on the screen until the visitor touches the page, and never moved after that.
  React.useEffect(() => {
    if (autoMake && !cropping && !touchedSince(source.pickedAt)) readyStep.current?.scrollIntoView({ block: "nearest" });
  }, [autoMake, cropping, source, headSearch, whitening, white, result]);
  // Closing More options moves the background's wait and Cancel up to the sizes.
  React.useEffect(() => {
    if (simple && whitening && !moreOpen) sizeStep.current?.scrollIntoView({ block: "nearest" });
  }, [simple, whitening, moreOpen]);
  // A form page: the wait for a white background, and its Cancel, come onto the
  // screen with the tap that starts them. It can be a large download.
  const whiteWait = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (buttonFirst && whitening) whiteWait.current?.scrollIntoView({ block: "nearest" });
  }, [buttonFirst, whitening]);

  /** Compress to the typed target, or to `kb` when a quick-size button passes one. */
  const run = async (kb?: number, { auto = false } = {}) => {
    setAttempt((n) => n + 1);
    untouched.current = false;
    if (!autoMake) setWhiteStopped(false);
    focusAtStart.current = document.activeElement;
    setBusy(true);
    setError(null);
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    // Clamp once here so a half-typed or below-minimum value (tapping the button
    // before the input blurs, common on mobile) still compresses to a sane
    // target, and reflect the clamped value back into the field.
    // The box is read as it stands: a tap or Enter can come before it is left.
    const typedNow = kb === undefined ? readKb(kbField.value) : null;
    const wanted = kb ?? typedNow?.kb ?? targetKb;
    const effectiveKb =
      Number.isFinite(wanted) && wanted >= minTarget
        ? Math.floor(wanted)
        : minTarget;
    if (effectiveKb !== targetKb) setTargetKb(effectiveKb);
    const typedMin = minKb ? { minKb: null, error: null } : parseMinKb(minimumFor(effectiveKb, typedNow?.minKb), effectiveKb);
    if (typedMin.error) {
      setError(typedMin.error);
      setBusy(false);
      return;
    }
    const floorKb = minKb ?? typedMin.minKb ?? undefined;
    const started = inputRef.current;
    try {
      let image: HTMLImageElement | HTMLCanvasElement = cropped?.canvas ?? source.image;
      const size = cropped ? { width: cropped.canvas.width, height: cropped.canvas.height } : source.size;
      const typed = sizeOptions && sizeOpen ? parseOutputSize(outputSize, size) : null;
      if (typed?.error) {
        // An earlier file isn't the size now asked for, so don't leave it to download.
        setResult(null);
        setError(typed.error);
        return;
      }
      const exactWidth = requiredWidth ?? typed?.px?.width;
      const exactHeight = requiredHeight ?? typed?.px?.height;
      const hasRequiredDimensions = !!(exactWidth && exactHeight);
      const hasRequiredAspect =
        !hasRequiredDimensions &&
        !!requiredAspectRatio &&
        Number.isFinite(requiredAspectRatio) &&
        requiredAspectRatio > 0;
      // A crop box locked to the typed size may be a pixel off its shape: nothing more is cut.
      const lockedCrop = !!crop && !!typedAspect && !typedCut;
      const differentShape =
        !!typed?.px && !!typed.bothSides && !lockedCrop && changesShape(size, typed.px);
      if (typedCut && typedHead) {
        // The head's place in the part kept in Adjust crop, at the size that is drawn.
        const part = crop ?? { x: 0, y: 0, ...source.size };
        const k = size.width / part.width;
        const cut = cutToTyped(size, {
          left: (typedHead.left - part.x) * k,
          right: (typedHead.right - part.x) * k,
          top: (typedHead.top - part.y) * k,
          bottom: (typedHead.bottom - part.y) * k,
        });
        if (cut) image = drawPart(image, cut);
      }
      const padded = differentShape && outputSize.fit === "pad";
      const scales = typed?.px ? [typed.px.width / size.width, typed.px.height / size.height] : [];
      let canvas = padded
        ? await padToExact(image, exactWidth!, exactHeight!)
        : hasRequiredDimensions
        ? await cropAndResizeToExact(
            image,
            exactWidth!,
            exactHeight!,
            "#ffffff"
          )
        : hasRequiredAspect
          ? cropToAspectRatio(image, requiredAspectRatio!, "#ffffff")
        : imageToCanvas(
            image,
            size.width,
            size.height,
            "#ffffff" // JPEG output — fill white so transparent areas don't go black
          );
      // A published per-side range (OCI: 200–900 px) is enforced by the portal,
      // so bring the image inside it before compressing.
      const sides = hasRequiredDimensions ? undefined : sidePx;
      if (sides) {
        const scale = sideRangeScale(canvas.width, canvas.height, sides.min, sides.max);
        if (scale !== 1) {
          canvas = await picaResizeTo(canvas, canvas.width * scale, canvas.height * scale);
        }
      }
      // A published width/height is the final output frame, not a lower bound.
      // Start at that exact frame and prevent compression from shrinking it.
      // Portals without published pixels can still scale down to hit a tight cap.
      const minDimensions = hasRequiredDimensions
        ? { width: exactWidth!, height: exactHeight! }
        : undefined;
      const res = await compressToCap(canvas, effectiveKb, {
        // Compression may shrink a resizable photo to hit the cap, but never
        // below a published per-side minimum.
        minScale: hasRequiredDimensions
          ? 1
          : sides
            ? Math.min(1, sides.min / Math.min(canvas.width, canvas.height))
            : smallestScale(canvas),
        minDimensions,
        minKb: floorKb,
        densityDpi: densityDpi ?? typed?.dpi ?? (await originalDpi(source.file)),
        // A fixed pixel frame can't shrink to reach the cap, so let quality
        // drop further there (e.g. Driving Licence 420×525 ≤ 20 KB). Resizable
        // photos keep the normal floor and report "could not fit" instead.
        allowLowQualityFallback: hasRequiredDimensions,
        // "Resize TO a size" tool: let the target actually bind. The default
        // 0.95 ceiling means an already-small image lands byte-identical for
        // every target above its q0.95/full-res size (e.g. 50 KB and 500 KB
        // produced the same file). Allowing full quality lets a larger target
        // keep more fidelity, so distinct targets give distinct results.
        maxQuality: 1,
      });
      if (inputRef.current !== started) return;
      // Only after a tap: a page that moves by itself under a finger turns a
      // scroll into a tap on whatever slides there, an ad included.
      revealResult.current = !auto;
      // Previous result URL is revoked by the cleanup effect on result change.
      setResult({
        url: URL.createObjectURL(res.blob),
        bytes: res.bytes,
        width: res.width,
        height: res.height,
        quality: res.quality,
        scale: res.scale,
        underCap: res.underCap,
        qualityReduced: res.qualityReduced,
        blob: res.blob,
        full: afterDownload ? canvas : undefined,
        target: effectiveKb,
        floorKb,
        typedPx: typed?.px ?? undefined,
        asked: typed?.asked,
        typedDpi: typed?.dpi,
        dpiAssumed: typed?.dpiAssumed,
        reshaped: differentShape ? (padded ? "padded" : "cropped") : null,
        // White edges fit the photo inside the size; cropping fills it.
        fromMiddle: typedCut && !typedHead,
        enlarged:
          (scales.length > 0 && (padded ? Math.min(...scales) : Math.max(...scales)) > 1) ||
          (!!photoEdit && !!requiredWidth && size.width < requiredWidth),
      });

      if (!asDocument) onUsed?.({ kb: effectiveKb, min: typedMin.minKb ? String(typedMin.minKb) : "" });

      const duration = typeof performance !== "undefined" ? performance.now() - t0 : 0;
      track({
        name: "tool_success",
        tool: toolName,
        device: deviceClass(),
        ms: Math.round(duration),
      });
    } catch (e) {
      console.error(e);
      track({
        name: "tool_failure",
        tool: toolName,
        device: deviceClass(),
        reason: isConnectionError(e) ? "load-error" : "compress-error",
      });
      setError(
        isConnectionError(e)
          ? CONNECTION_LOST
          : FILE_NOT_MADE,
      );
    } finally {
      setBusy(false);
    }
  };

  // On a form page the button is on screen before the face has been found. Pressed
  // then, it waits for the face: the file used to be the whole scene with a small
  // head in it (/exam-requirements/driving-licence/, 28 Dec 2026). The search has a
  // time limit, and a crop the person chose is never waited for.
  const [heldFor, setHeldFor] = React.useState<ToolSource | null>(null);
  const held = heldFor === source && headDoneFor !== source;
  const heldKb = React.useRef<number | undefined>(undefined);
  /**
   * The face finder couldn't be loaded, as on a lost connection. Without another look every
   * later press cut the photo from its middle again, a wall with no person in it (30 Dec
   * 2026). Not while a slow search still goes on: that one offers what it finds.
   */
  const canSearchAgain = () =>
    looksForHead && headSearch === "unknown" && lookedAt.current === source &&
    cropFor?.source !== source && navigator.onLine !== false && !savingData();
  /** Makes the file, for the typed size or the one tapped, once the head is found. */
  const press = (kb?: number) => {
    const again = canSearchAgain();
    const wait = again || (looksForHead && headDoneFor !== source && (typedCut || untouched.current));
    if (!wait) return void run(kb);
    if (again) {
      lookedAt.current = null;
      setHeadDoneFor(null);
      setSearches((n) => n + 1);
      // Its face was never checked.
      setResult(null);
    }
    heldKb.current = kb;
    if (kb) setTargetKb(kb);
    setError(null);
    setHeldFor(source);
  };
  React.useEffect(() => {
    if (!looksForHead || headDoneFor === source || !(held || autoMake)) return;
    const timer = setTimeout(() => {
      // The look itself can hold the page past the limit: then it has answered already.
      if (lookedAt.current === source) return;
      // The search goes on, and a head it still finds is offered.
      setHeadSearch("unknown");
      setHeadDoneFor(source);
    }, held ? FIND_HEAD_TIMEOUT_MS : AUTO_HEAD_WAIT_MS);
    return () => clearTimeout(timer);
  }, [looksForHead, headDoneFor, source, held, autoMake]);
  // Makes the file once a change to the crop, just asked for, is on the page.
  const [makeNext, setMakeNext] = React.useState<{ kb?: number } | null>(null);
  React.useEffect(() => {
    // With autoMake the effect that makes the photo by itself takes the press along.
    if (autoMake || heldFor !== source || headDoneFor !== source) return;
    setHeldFor(null);
    // From here a face still found is offered, not swapped in: a crop that moved under the
    // running file dropped it, and the press did nothing (30 Dec 2026).
    untouched.current = false;
    setMakeNext({ kb: heldKb.current });
  }, [heldFor, headDoneFor, source, autoMake]);
  React.useEffect(() => {
    if (!makeNext) return;
    setMakeNext(null);
    void run(makeNext.kb);
    // run is new each render; this one has the new crop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [makeNext]);

  const backgroundButton = React.useRef<HTMLButtonElement>(null);
  // The button was disabled, and Cancel goes away, so the keyboard lost its place.
  const wasWhitening = React.useRef(false);
  React.useEffect(() => {
    if (wasWhitening.current && !whitening && !autoMake && document.activeElement === document.body) {
      // With More options closed, its place is by the sizes.
      (backgroundButton.current ?? sizeStep.current?.querySelector("button"))?.focus({ preventScroll: true });
    }
    wasWhitening.current = whitening;
  }, [whitening, autoMake]);

  const makeWhite = async ({ keepResult = false } = {}) => {
    const thisRun = ++whiteRun.current;
    setWhitening(true);
    setWhiteError(false);
    setWhiteStopped(false);
    // The old file goes on the tap, not when the new background lands: removed
    // later, its space closed up by itself and the page jumped (0.104 at
    // 390 x 844, driving licence page, 11 Dec 2026).
    // autoMake keeps the photo it already made on the page, to download meanwhile,
    // and replaces it in the same place when the white one is made.
    if (!keepResult) setResult(null);
    try {
      // No clock of its own: the cut-out gives up when its download stops coming
      // or its work takes too long, and there is Cancel meanwhile.
      const canvas = await withWhiteBackground(source);
      if (whiteRun.current !== thisRun) return;
      setWhiteFor({ source, canvas });
    } catch (err) {
      if (whiteRun.current !== thisRun) return;
      console.error("[resize-kb] could not make the background white", err);
      track({ name: "tool_failure", tool: toolName, device: deviceClass(), reason: "white-background" });
      setWhiteError(true);
    } finally {
      if (whiteRun.current === thisRun) setWhitening(false);
    }
  };

  /** From a button further down: its progress and Cancel are by Download with autoMake. */
  const tapWhite = () => {
    if (autoMake) showReady();
    void makeWhite({ keepResult: autoMake });
  };

  const cancelWhite = () => {
    whiteRun.current += 1;
    setWhitening(false);
    setWhiteStopped(true);
  };

  // autoMake: the face first, then the photo, so there is a file in seconds;
  // then the background, then the photo again. One heavy step at a time, so a
  // cheap phone isn't running two models at once. Again after each change to
  // the crop or background. A typed KB still waits for the button.
  const autoWhiteFor = React.useRef<ToolSource | null>(kept?.current?.ownBackground ? source : null);
  const autoMadeFrom = React.useRef<unknown>(undefined);
  React.useEffect(() => {
    if (!autoMake || headDoneFor !== source || cropping || busy) return;
    const pressed = heldFor === source;
    if (pressed || autoMadeFrom.current !== cropped) {
      autoMadeFrom.current = cropped;
      setHeldFor(null);
      void run(pressed ? heldKb.current : undefined, { auto: !pressed });
      return;
    }
    if (whitening || autoWhiteFor.current === source) return;
    autoWhiteFor.current = source;
    if (!savingData()) void makeWhite({ keepResult: true });
    // run and makeWhite are new each render; these are what they read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoMake, headDoneFor, source, cropping, whitening, busy, cropped, heldFor]);

  React.useEffect(() => {
    if (!kept) return;
    const ownBackground = autoWhiteFor.current === source && !white && !whitening && !whiteError;
    kept.current = { kb: targetKb, min: minText, ownBackground };
  });

  const remakeButton = (
    <Button variant="cta" size={simple || autoMake ? "lg" : "sm"} className={simple ? "w-full" : autoMake ? "h-auto min-h-12 w-full whitespace-normal px-3 py-2 sm:w-auto sm:px-6" : undefined} onClick={() => press()} disabled={held || (whitening && !autoMake)}>
      {remakeLabel}
    </Button>
  );
  const fileName = (kb: number) => (asDocument ? `${form.examWorkflow?.examId ?? "my"}-document` : downloadName ?? `resized-${kb}kb`);
  const handleDownload = () => {
    if (!result) return;
    downloadBlob(result.blob, `${fileName(result.target)}.jpg`, toolName);
    if (simple) rememberLastSize(result.target);
  };

  const handleShare = async () => {
    if (!result) return;
    await shareFile(result.blob, `${fileName(result.target)}.jpg`, "Resized photo");
  };

  // The source is already at full quality + resolution yet still under the
  // requested target — no portal band applies, so a bigger target can't
  // produce a bigger file without enlarging the image. Surface this instead
  // of silently returning a tiny file (the "50 KB and 500 KB look identical"
  // confusion when the upload was already small).
  // Changing the background draws the photo at most MAX_EDIT_SIDE_PX long, so a
  // phone doesn't run out of memory. Said only when that is what limits the file.
  const whiteShrank = freeCrop && !!white && white.width < source.size.width;
  const atFullFidelity =
    !!result &&
    !whiteShrank &&
    result.underCap &&
    !result.floorKb &&
    result.scale >= 0.999 &&
    result.quality >= 0.999 &&
    result.bytes < kbCapBytes(result.target) * 0.95;

  /** The size the visitor's gallery shows, not that of our JPG copy of an iPhone photo. */
  const originalBytes = source.pickedBytes ?? source.file.size;
  const croppedAlt = photoEdit ? "Your photo, ready to resize" : "Original, cropped closer";
  // autoMake has a result almost at once, so "Before" is the photo as it was
  // added; showing the crop on white there made Before and After look the
  // same (owner, 15 Dec 2026).
  // With a free crop on white too: anything the cut-out dropped was missing from
  // both pictures. Until there is a result, the one picture shows the edit.
  const showOriginal = autoMake || !cropped || (freeCrop && !!white && !!result);
  const before = showOriginal ? { url: source.url, alt: "Original" } : { url: cropped.url, alt: croppedAlt };
  const autoFindingHead = !!autoMake && !!frameHead && headDoneFor !== source && !result;
  const afterProcessing = busy || whitening || autoFindingHead;
  const scanningSrc = result?.url ?? cropped?.url ?? (source.thumbUrl || source.url);

  if (cropping && photoEdit) {
    // The height is held from the tap, so a slow load doesn't move the page.
    return (
      <div ref={cropArea} className={`${CROP_H} min-h-[calc(var(--crop-h)+10.5rem)] scroll-mt-20`}>
        {CropPanel ? (
          <CropPanel
            src={uncroppedUrl}
            photoSize={source.size}
            aspect={editAspect ?? typedAspect}
            crop={typedCut ? cutToTyped(source.size, typedHead) : crop}
            onCancel={closeCrop}
            // Its usual hint is about heads; this may be a signature.
            hint={freeCrop && !typedHead ? "" : undefined}
            onApply={(rect) => {
              setCropFor(freeCrop && coversPhoto(rect, source.size) ? null : { source, rect });
              setResult(null);
              closeCrop();
            }}
          />
        ) : (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> Opening the crop box…
          </p>
        )}
      </div>
    );
  }

  const preview = (
    <>
      {/* The preview keeps one footprint before and after compressing, so
          the result doesn't move the page. When the single preview split
          into Before / After halves on the result, the photo slid aside,
          came out shorter and everything below jumped up (layout shift
          0.259 at 390 x 844, 0.18 on laptops, 9 Dec 2026).
          Phones: one full-width box, fixed height, big enough to check the
          head, chin and ears; once there is a result it shows the result,
          with Before / After on the label line to compare. Wider screens:
          Before and After side by side, the After box empty until the
          result fills it. */}
      {!smUp ? (
      <div>
        <div className="mb-1 flex h-10 items-center justify-center gap-2">
          {result ? (
            (["before", "after"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={phoneView === v}
                onClick={() => setPhoneView(v)}
                className={`eyebrow h-9 rounded-full border px-4 text-xs ${
                  phoneView === v
                    ? "border-transparent bg-brand-soft text-foreground"
                    : "border-hairline-strong text-muted-foreground"
                }`}
              >
                {v === "before" ? "Before" : "After"}
              </button>
            ))
          ) : (
            <p className="eyebrow text-xs text-muted-foreground">Before</p>
          )}
        </div>
        <PreviewFrame>
          <div className={autoMake ? `${PHONE_PREVIEW_BOX} [@media(max-height:600px)]:max-h-28 [@media(min-height:601px)_and_(max-height:700px)]:max-h-40` : PHONE_PREVIEW_BOX} aria-busy={(afterProcessing && (!result || phoneView === "after")) || undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={result && phoneView === "after" ? result.url : before.url}
              alt={result && phoneView === "after" ? "Compressed result" : before.alt}
              className={PHONE_PREVIEW_IMG}
            />
            {afterProcessing && (!result || phoneView === "after") && <ScanOverlay />}
          </div>
        </PreviewFrame>
      </div>
      ) : (
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <p className="eyebrow text-center text-xs text-muted-foreground">Before</p>
          <PreviewFrame>
            <div className={PREVIEW_BOX}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={before.url}
                alt={before.alt}
                className={PREVIEW_IMG}
              />
            </div>
          </PreviewFrame>
        </div>
        <div className="space-y-1">
          <p className="eyebrow text-center text-xs text-muted-foreground">After</p>
          <PreviewFrame>
            <div className={PREVIEW_BOX} aria-busy={afterProcessing || undefined}>
              {result ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={result.url} alt="Compressed result" className={PREVIEW_IMG} />
              ) : afterProcessing ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={scanningSrc} alt="" aria-hidden className={`${PREVIEW_IMG} opacity-60`} />
              ) : null}
              {afterProcessing && <ScanOverlay />}
            </div>
          </PreviewFrame>
        </div>
      </div>
      )}
    </>
  );

  const quickSizeButtons = quickSizes && <QuickSizes busy={busy || (whitening && !autoMake)} onPick={press} />;

  const errorNote = error && (
    <p key={attempt} ref={simple ? revealNote : undefined} role="alert" className="scroll-mb-40 scroll-mt-20 border-l-2 border-red-500 bg-red-50/60 py-2 pl-3 pr-2 text-red-900 text-sm dark:border-red-700 dark:bg-red-900/20 dark:text-red-300">
      {error}
    </p>
  );

  const pressOnEnter = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (!busy && !held && !(whitening && !autoMake)) press();
  };

  const minimumField = minField && !minKb && (
      <label className="text-sm">
        <span className="eyebrow mb-1 block">Minimum (KB, optional)</span>
        <input
          type="text"
          inputMode="numeric"
          aria-label="Minimum size in KB, optional"
          value={minText}
          onChange={(e) => {
            setMinText(e.target.value);
            // The file on screen was made without it.
            if (simple) setResult(null);
          }}
          onKeyDown={pressOnEnter}
          placeholder="none"
          className="h-10 w-28 rounded-md border border-hairline-strong bg-background px-3 font-mono text-[14px]"
        />
      </label>
    );

  const targetInput = (
    <input
      id={simple || buttonFirst ? targetId : undefined}
      type="text"
      aria-label="Target size in KB"
      {...kbField}
      onKeyDown={pressOnEnter}
      className={`h-10 ${simple || buttonFirst ? "min-w-[5.5rem] flex-1" : "w-32"} rounded-md border border-hairline-strong bg-background px-3 font-mono text-[14px]`}
    />
  );
  // The label stays (hidden) under the spinner, so the button keeps its width
  // and the row doesn't re-wrap while it runs.
  const compressButton = (
    <Button variant={simple || autoMake ? "outline" : "cta"} onClick={() => press()} disabled={busy || held || (whitening && !autoMake)} className="relative h-auto min-h-10 max-w-full whitespace-normal">
      <span className={busy || held ? "invisible" : undefined}>{actionLabel}</span>
      {(busy || held) && (
        <Loader2 className="absolute h-4 w-4 animate-spin" strokeWidth={1.75} role="img" aria-label="Compressing" />
      )}
    </Button>
  );

  const outputSizeControls = sizeOptions && (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-11"
        aria-expanded={sizeOpen}
        onClick={() => {
          setSizeOpen((open) => !open);
          setError(null);
          if (outputSize.width || outputSize.height || outputSize.dpi) setResult(null);
        }}
        disabled={busy}
      >
        <Ruler className="h-4 w-4" strokeWidth={1.75} />
        {sizeOpen ? "Remove pixels, cm or DPI" : "Set pixels, cm or DPI"}
      </Button>
      {sizeOpen && (
        <OutputSizeFields
          value={outputSize}
          onChange={(next) => {
            setOutputSize(next);
            setError(null);
            // The file on screen is no longer the size asked for.
            setResult(null);
          }}
          disabled={busy}
        />
      )}
    </div>
  );

  const outputNote = requiredWidth && requiredHeight ? (
    <span className="text-xs text-muted-foreground">
      Output: {requiredWidth}×{requiredHeight}px
    </span>
  ) : requiredAspectRatio ? (
    <span className="text-xs text-muted-foreground">
      Output width ÷ height: {requiredAspectRatio.toFixed(3)}
    </span>
  ) : null;

  const sizeControls = (
    <>
      {buttonFirst ? (
        <div ref={sizeStep} className="scroll-mb-40 scroll-mt-20 text-sm">
          {minimumField && <div className="mb-3">{minimumField}</div>}
          <label htmlFor={targetId} className="eyebrow mb-1 block">Target size (KB)</label>
          <div className="flex flex-wrap gap-3 sm:max-w-md">
            {targetInput}
            {compressButton}
          </div>
          {outputNote && <p className="mt-1">{outputNote}</p>}
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          {minimumField}
          <label className="text-sm">
            <span className="eyebrow mb-1 block">Target size (KB)</span>
            {targetInput}
          </label>
          {compressButton}
          {outputNote}
        </div>
      )}

      {outputSizeControls}

      {quickSizeButtons}

      {errorNote}
    </>
  );

  // It arrives a moment after the photo, so on a form page it sits under the button
  // and never pushes it from under a finger (/exam-requirements/upsc/, 28 Dec 2026).
  const faceNote = faceCoverage && FaceCheck && (
    <FaceCheck
      source={source}
      rule={faceCoverage}
      crop={crop}
      onFinding={setFaceLine}
      onCropChange={(rect) => {
        setCropFor(rect ? { source, rect } : null);
        setResult(null);
      }}
    />
  );

  const whiteNote = white && (
    <p role="status" className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
      {/* The cut-out looks for a person or an object, and can drop a thin pen line. */}
      {freeCrop
        ? "Check that nothing is missing, such as hair, ears or part of a signature, and none of the old background is left."
        : "Check that your hair, ears and shoulders are whole and none of the old background is left."}{" "}
      If it isn&apos;t right, go back to the original background{simple && " under More options"}.
      {!autoMake && <> Then press &ldquo;{actionLabel}&rdquo;.</>}
    </p>
  );

  // With Cancel. In the simple layout it stays on screen when More options is closed.
  const whiteningStatus = whitening && (autoMake ? (
    // Cancel floats beside the words: under them it could sit too near the ad on a
    // small phone, and in a column of its own it made them ten lines tall at 320 px.
    <div role="status" className="flow-root text-sm text-muted-foreground">
      <Button variant="outline" size="sm" onClick={cancelWhite} className="float-right ml-3">
        Cancel
      </Button>
      <Loader2 className="mr-2 inline h-4 w-4 animate-spin align-[-3px]" strokeWidth={1.75} />
      <CutoutDownloadWords>Making the background white…</CutoutDownloadWords>
      {result && " You can download your photo now, on its own background."}
    </div>
  ) : (
    <div ref={whiteWait} role="status" className="flex scroll-mb-40 scroll-mt-20 flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
      <span><CutoutDownloadWords>Making the background white…</CutoutDownloadWords></span>
      <Button variant="ghost" size="sm" onClick={cancelWhite}>
        Cancel
      </Button>
    </div>
  ));

  const whiteErrorNote = whiteError && (
    <p ref={simple ? revealNote : undefined} role="alert" className="scroll-mb-40 scroll-mt-20 border-l-2 border-red-500 bg-red-50/60 py-2 pl-3 pr-2 text-sm text-red-900 dark:border-red-700 dark:bg-red-900/20 dark:text-red-300">
      The background couldn&apos;t be changed, or it took too long.{" "}
      {autoMake
        ? "Your photo keeps its own background. Check your connection and try again."
        : <>Check your connection and try again, or press &ldquo;{actionLabel}&rdquo; to use the photo as it is.</>}
    </p>
  );
  const whiteStoppedText =
    whiteStopped &&
    (autoMake
      ? "Stopped, so your photo keeps its own background. The download may carry on until you close this page. "
      : `Stopped. The download may carry on until you close this page. Press “${actionLabel}” to get your photo. `);

  const missingHeadNote = frameHead && headDoubt === "missing" && (
    <p role="status" className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
      {FACE_DOUBT.missing}
    </p>
  );

  // Beside Download, in place of a green tick the tool can't back: a sideways photo once came
  // out as a wall and a shoulder, with nothing said (30 Dec 2026).
  const faceDoubtNote = headDoubt && headDoubt !== "looking" && !(frameHead && headDoubt === "missing") && (
    <div className="space-y-2 border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
      <p role="status">{FACE_DOUBT[headDoubt]}</p>
      {headDoubt === "late" && lateCrop && (
        <Button
          variant="outline"
          size="sm"
          // autoMake makes the photo again while the background is being changed.
          disabled={busy || (whitening && !autoMake)}
          onClick={() => {
            setHeadFor({ source, rect: lateCrop });
            setHeadSearch("framed");
            // autoMake makes it again by itself after a new crop: as for a press, or the
            // keyboard would lose its place with this button.
            if (!autoMake) setMakeNext({});
            else {
              heldKb.current = undefined;
              setHeldFor(source);
            }
          }}
        >
          Crop to the face
        </Button>
      )}
    </div>
  );

  // Only once the picture has been looked at, and with an "if": it may still be a photo.
  const switchDocument = (on: boolean) => {
    setDocumentFor(on ? source : null);
    setCropFor(null);
    setHeadFor(null);
    setHeadDoneFor(null);
    setWhiteFor(null);
    setResult(null);
    if (on) return setMakeNext({});
    // Back to a photo, the face is looked for again first. This button goes away, so the
    // keyboard moves to the one that makes the photo.
    sizeStep.current?.scrollIntoView({ block: "nearest" });
    sizeStep.current?.querySelector("button")?.focus({ preventScroll: true });
  };
  const documentNote = asDocument ? (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
      <p role="status">Kept whole: nothing is cut off.</p>
      <Button variant="outline" size="sm" onClick={() => switchDocument(false)} disabled={busy}>
        It&apos;s a photo, cut it to shape
      </Button>
    </div>
  ) : maybeDocument && (
    <div className="space-y-2 rounded-lg border border-hairline bg-card p-4 text-sm">
      <p role="status" className="text-ink">
        If this is an ID card or another document, the photo shape cuts off its sides.
      </p>
      <Button variant="outline" className="h-auto min-h-10 whitespace-normal" onClick={() => switchDocument(true)} disabled={busy || held || whitening}>
        Keep it whole, under {targetKb} KB
      </Button>
    </div>
  );

  const photoEditControls = photoEdit && (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button ref={cropButton} variant="outline" className="h-auto min-h-10 max-w-full whitespace-normal" onClick={openCrop} disabled={busy || held || whitening}>
          <Crop className="h-4 w-4" strokeWidth={1.75} /> Adjust crop
        </Button>
        {white ? (
          <Button
            ref={backgroundButton}
            variant="outline"
            disabled={busy}
            onClick={() => {
              setWhiteFor(null);
              setResult(null);
            }}
          >
            Use original background
          </Button>
        ) : offerWhite && (
          <Button ref={backgroundButton} variant="outline" onClick={tapWhite} disabled={busy || held || whitening}>
            Make background white
          </Button>
        )}
      </div>
      {cropError && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {CROP_BOX_FAILED}
        </p>
      )}
      {frameHead && headDoubt === "missing" ? !autoMake && missingHeadNote : crop && !cropFor && (
        <p className={`text-sm text-muted-foreground${looksForHead ? " min-h-[3.75rem]" : ""}`}>
          {headDoubt === "looking" && "Finding your face… "}
          The edges are trimmed to the form&apos;s photo shape. If your whole head isn&apos;t
          showing, adjust the crop.
        </p>
      )}
      {/* One height for all three, so neither the wait nor its end moves the page.
          With a free crop it is held only from the tap, to keep the photo close. */}
      {offerWhite && <div className={freeCrop && !whitening && !(white && !(simple && result)) && !whiteError ? undefined : "min-h-[8.5rem] sm:min-h-[3.75rem]"}>
        {!white && (autoMake || !whitening) && (
          // Its space is kept, but the wait by Download already says it (autoMake).
          <p className={`text-sm text-muted-foreground${whitening ? " invisible" : ""}`}>
            {!autoMake && whiteStoppedText}
            Making the background white downloads 50 to 100 MB the first time. Use Wi-Fi if you can.
          </p>
        )}
        {!autoMake && whiteningStatus}
        {!autoMake && !(simple && result) && whiteNote}
      </div>}
      {!autoMake && whiteErrorNote}
    </div>
  );

  // What the person must know about this file, whichever layout shows it.
  const resultWarnings = result && (
    <>
      {result.dpiAssumed && (
        <p className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          You left DPI empty, so we used {result.typedDpi}. If your form gives a DPI, type it and
          compress again: the pixel size depends on it.
        </p>
      )}
      {(result.reshaped || result.enlarged) && (
        <p className="flow-root border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          {simple && result.reshaped === "cropped" && (
            <span className="float-right ml-3">
              <ResultThumb url={result.url} />
            </span>
          )}
          {result.reshaped === "cropped" &&
            "The edges were cropped to make this shape. Check that nothing important is missing. "}
          {result.fromMiddle && typedHead && (
            <Button variant="outline" size="sm" className="my-1" disabled={busy || whitening} onClick={() => press()}>
              Crop to the face
            </Button>
          )}
          {result.reshaped === "padded" && "White edges were added to make this shape. "}
          {result.enlarged && "The photo was enlarged, so it may look soft."}
        </p>
      )}
      {result.qualityReduced && (
        <p className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          Quality was reduced to fit {result.target} KB at the required size.
          Zoom in and check your face is still sharp — if it looks blurry,
          crop closer or retake the photo in brighter light.
        </p>
      )}
      {!result.underCap && (
        <p className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          {autoMake
            ? `Over ${result.target} KB: ${formatKb(result.bytes)} is the smallest it can go without turning blurry. `
            : `${formatKb(result.bytes)} is the smallest this image can go without turning blurry. `}
          {autoMake
            ? "Crop closer, or pick a larger size if your form allows one."
            : result.typedPx
            ? "Set a smaller width and height, or a higher target, if your form allows it."
            : "Cropping closer to the subject usually fixes it — or use a slightly higher target if your form allows one."}
        </p>
      )}
      {whiteShrank && result.scale >= 0.999 && !result.typedPx && (
        <p className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          Changing the background limited this photo to {MAX_EDIT_SIDE_PX.toLocaleString("en-IN")} pixels
          on its longest side.
        </p>
      )}
      {requiredWidth && requiredHeight &&
        (result.width !== requiredWidth || result.height !== requiredHeight) && (
        <p className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          The output could not be prepared at the required {requiredWidth}×
          {requiredHeight}px. Try a clearer, less-cropped original.
        </p>
      )}
      {!requiredWidth &&
        !requiredHeight &&
        requiredAspectRatio &&
        !matchesAspectRatio(result.width, result.height, requiredAspectRatio) && (
          <p className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
            The output could not retain the published width-to-height ratio.
            Try a larger or clearer original.
          </p>
        )}
    </>
  );
  // Under an exam's name, that exam's own limit: a photo made to a typed 2 MB passed as
  // "needs 20–2000 KB" (30 Dec 2026). A page that offers common sizes sets no limit itself.
  const needs = requirementLabel && !quickSizes ? { min: minKb, max: defaultKb } : { min: result?.floorKb, max: result?.target ?? targetKb };
  const resultNotes = result && (
    <>
      {!autoMake && faceDoubtNote}
      {!autoMake && resultWarnings}
      {atFullFidelity && (
        <p className="border-l-2 border-brand bg-brand-soft/50 py-2 pl-3 pr-2 text-sm text-foreground">
          This is the best quality at {result.width} × {result.height} px: {formatKb(result.bytes)}. It is under your {result.target} KB limit.
        </p>
      )}
      {frameHead && !white && !whitening && (
        <div className="space-y-2 border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          <p>
            The background is as it was in your photo. {backgroundNote}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              // Otherwise its progress and Cancel button are by the crop button.
              if (!autoMake) cropButton.current?.scrollIntoView({ block: "center" });
              tapWhite();
            }}
          >
            Make it white
          </Button>
        </div>
      )}
    </>
  );

  const fileDetails = result && (
    <>
      {"share" in navigator && (
        <Button variant="outline" size="sm" onClick={handleShare}>
          <Share2 className="h-4 w-4" strokeWidth={1.75} /> Share
        </Button>
      )}
      <span className="spec normal-case tracking-[0.06em] text-ink-faint">
        Your photo was {formatKb(originalBytes)}
      </span>
    </>
  );

  const staleNote = (
    <p role="status" className="text-sm text-muted-foreground">
      {outOfDate("size", 1)}
    </p>
  );

  const downloadRowOnly = (result || autoMake) && (
    <div ref={downloadRow} className={DOWNLOAD_ROW}>
      {stale ? remakeButton : result ? (
        <>
          <Button
            variant="cta"
            size={autoMake ? "lg" : "sm"}
            className={autoMake ? "h-auto min-h-12 w-full whitespace-normal px-3 py-2 sm:w-auto sm:px-6" : "h-auto min-h-8 max-w-full whitespace-normal"}
            onClick={handleDownload}
          >
            <Download className="h-4 w-4" strokeWidth={1.75} /> Download JPG ·{" "}
            {formatKb(result.bytes)}
          </Button>
          {!autoMake && fileDetails}
        </>
      ) : (
        // autoMake: the photo is on its way, and its button is already in place.
        <Button variant="cta" size="lg" className="w-full sm:w-auto" disabled>
          {afterProcessing ? (
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Download className="h-4 w-4" strokeWidth={1.75} />
          )}{" "}
          Download JPG
        </Button>
      )}
    </div>
  );
  // The large picture is above the screen by now on a phone, so the one to check goes
  // beside or right above Download (30 Dec 2026): scrolling down to the button shows both.
  const downloadButtons =
    buttonFirst && result && !stale ? (
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <ResultThumb url={result.url} />
        {downloadRowOnly}
      </div>
    ) : (
      downloadRowOnly
    );

  // autoMake: under Download, where it can't push the button away from a finger or
  // under the ad at the bottom of a phone. The room for it is there from the start.
  const readyNotes = autoMake && (
    <div className="min-h-36 space-y-2">
      {missingHeadNote}
      {result && faceDoubtNote}
      {resultWarnings}
      {result && photoLook?.note}
      {headDoubt === "looking" && !result && (
        <p role="status" className="text-sm text-muted-foreground">Finding your face…</p>
      )}
      {whiteningStatus}
      {whiteNote}
      {whiteErrorNote}
      {!white && !whitening && !whiteError && (whiteStopped || (result && savingData())) && (
        <p role="status" className="text-sm text-muted-foreground">
          {whiteStoppedText || "The background is as it was in your photo."}
        </p>
      )}
    </div>
  );

  const nextStepCards = result && !hideNextSteps && (
    <WorkflowNextSteps
      getBlob={async () => result.blob}
      filename="resized-photo.jpg"
      assetKind={examWorkflow || (photoEdit && !freeCrop) ? "photo" : "image"}
      rememberForExamKit={!!examWorkflow}
      examId={examWorkflow?.examId}
      steps={examWorkflow
        ? (() => {
            const next = examPhotoNextAction(examWorkflow);
            return [{
              ...next,
              icon: <FileStack className="h-4 w-4" strokeWidth={1.75} />,
            }];
          })()
        : nextSteps ?? [
            {
              slug: "compliance-checker",
              label: "Run a photo pre-check",
              hint: "Check measurable image issues before using the file",
              icon: <ScanSearch className="h-4 w-4" strokeWidth={1.75} />,
            },
            // Not where the crop is already offered above.
            ...(freeCrop
              ? []
              : [{
                  slug: "image-crop",
                  label: "Adjust the crop",
                  hint: "Trim the image, then return here to recheck its final KB size",
                  icon: <Crop className="h-4 w-4" strokeWidth={1.75} />,
                }]),
          ]}
    />
  );

  if (simple) {
    const inUse = [
      minText.trim() && "minimum KB",
      sizeOpen && (outputSize.width || outputSize.height || outputSize.dpi) && "pixels, cm or DPI",
      cropFor?.source === source && "crop",
      white && "white background",
    ].filter((name): name is string => !!name);
    // An error is about the size just asked for, so the file made before it
    // steps aside instead of saying "Done" beside it.
    const shown = error ? null : result;
    // A large photo is scaled down when a phone opens it: 4000 px became "2500 px".
    const original = source.originalSize ?? source.size;
    return (
      <div className="space-y-4">
        <div className="space-y-3 sm:grid sm:grid-cols-2 sm:gap-6 sm:space-y-0">
          <SimplePhoto
            before={before}
            after={shown && { url: shown.url, alt: "Compressed result" }}
            details={`${original.width} × ${original.height} px, ${formatKb(originalBytes)}`}
            view={phoneView}
            onView={setPhoneView}
            working={busy || held || whitening}
          />
          <div className="min-w-0 space-y-4">
            <div ref={sizeStep} className="scroll-mb-40 space-y-3">
              {quickSizes && (
                <SizeQuestion
                  sizes={QUICK_SIZES_KB}
                  chosen={busy || held || stale || (!shown && lastUsed) ? targetKb : shown?.target}
                  disabled={busy || held || whitening}
                  lastTime={lastTime}
                  onPick={press}
                />
              )}
              <div className="text-sm">
                <label htmlFor={targetId} className="eyebrow mb-1 block">Target size (KB)</label>
                <div className="flex flex-wrap gap-3">
                  {targetInput}
                  {compressButton}
                </div>
              </div>
              {errorNote}
              {/* The background's wait and what came of it, while its button is out of sight. */}
              {!moreOpen && (
                <>
                  {whiteningStatus}
                  {whiteErrorNote}
                  {whiteStopped && !whitening && !shown && (
                    <p role="status" className="text-sm text-muted-foreground">{whiteStoppedText}</p>
                  )}
                </>
              )}
            </div>
            {/* Space held from the tap, as in the other layout. On a second run the
                earlier file keeps its space but can't be seen or downloaded: it
                isn't the size just asked for. */}
            <ResultSpace
              key={source.url}
              filled={busy || held || (shown !== null && !stale)}
              hold={!error}
              note={stale ? <>{staleNote}<span className="mt-3 block">{remakeButton}</span></> : whitening ? null : "You changed something, so the earlier file is gone. Tap a size to make a new one."}
              className="relative min-h-[12rem]"
            >
                {(busy || held) && (
                  <div role="status" className="absolute inset-x-0 top-0 flex h-48 items-center justify-center gap-2 text-sm text-muted-foreground">
                    {held && "Finding your face…"}
                    <Loader2 className="h-6 w-6 animate-spin text-brand" strokeWidth={1.75} role="img" aria-label="Compressing" />
                  </div>
                )}
                {shown && (
                  <div ref={resultBlock} className={`scroll-mb-40 scroll-mt-20 space-y-3${busy || held ? " invisible" : ""}`}>
                    <SimpleResultLine
                      file={shown}
                      original={{ ...original, bytes: originalBytes }}
                    />
                    {/* Before Download, so nobody saves the file without seeing them. */}
                    {resultNotes}
                    {whiteNote}
                    <div ref={downloadRow} className="space-y-2">
                      <Button variant="cta" size="lg" className="w-full" onClick={handleDownload}>
                        <Download className="h-5 w-5" strokeWidth={1.75} /> Download JPG
                      </Button>
                      {"share" in navigator && (
                        <Button variant="outline" className="w-full" onClick={handleShare}>
                          <Share2 className="h-4 w-4" strokeWidth={1.75} /> Share
                        </Button>
                      )}
                    </div>
                  </div>
                )}
            </ResultSpace>
          </div>
        </div>
        <MoreOptions open={moreOpen} onToggle={() => setMoreOpen((open) => !open)} inUse={inUse}>
          {minimumField}
          {photoEditControls}
          {outputSizeControls}
          {/* The first one is off the screen by the time these are filled in. */}
          {compressButton}
        </MoreOptions>
        {shown && !stale && nextStepCards}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {preview}

      {/* autoMake: nothing to press first, so Download comes right under the photo,
          in a place kept for it from the start. It was 2,250 px down a 390 px phone
          on /passport-photo/ (28 Dec 2026). */}
      {autoMake && (
        <div ref={readyStep} className="scroll-mb-40 scroll-mt-20 space-y-3">
          {downloadButtons}
          {readyNotes}
        </div>
      )}
      {autoMake && <div className="flex min-h-8 flex-wrap items-center gap-3">{!stale && fileDetails}</div>}

      {!buttonFirst && faceNote}

      {!buttonFirst && photoEditControls}

      {sizeControls}

      {buttonFirst && faceNote}

      {buttonFirst && (!result || stale) && documentNote}

      {/* The result's space is held from the tap on "Compress to size" (busy),
          so the content below moves while the tap still counts as the cause,
          not when the result lands up to a second later on a slow phone
          (0.184 on /exam-requirements/upsc/ at 390 x 844, 9 Dec 2026). The
          height is the shortest result block measured (resize-kb, UPSC). */}
      {(busy || held || result) && (
        <div className="min-h-[470px] sm:min-h-[384px]">
      {held && !busy && (
        <p role="status" className="flex h-40 items-center justify-center text-sm text-muted-foreground">
          Finding your face…
        </p>
      )}
      {busy && !result && (
        <div role="status" className="flex h-40 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-brand" strokeWidth={1.75} role="img" aria-label="Compressing" />
        </div>
      )}
      {stale && !held && !autoMake && (
        <div className="space-y-3">
          {staleNote}
          {downloadButtons}
        </div>
      )}
      {result && !stale && (
        <div className="space-y-3">
          {/* The compliance receipt — the verdict an applicant actually needs. */}
          <ComplianceReceipt
            requirement={requirementLabel ?? (result.floorKb ? `${result.floorKb}–${result.target} KB range` : `${result.target} KB target`)}
            checks={[
              {
                label: "File size",
                value: `${formatKb(result.bytes)} (needs ${needs.min ? `${needs.min}–` : "≤ "}${needs.max} KB)`,
                ok:
                  result.bytes <= kbCapBytes(needs.max) &&
                  (!needs.min || result.bytes >= kbFloorBytes(needs.min)),
              },
              ...(requiredWidth && requiredHeight
                ? [
                    {
                      label: "Dimensions",
                      value: `${result.width}×${result.height}px (needs ${requiredWidth}×${requiredHeight})`,
                      ok:
                        result.width === requiredWidth && result.height === requiredHeight,
                    },
                  ]
                : []),
              ...(result.typedPx
                ? [
                    {
                      label: "Dimensions",
                      value: `${result.width}×${result.height}px (you asked for ${result.asked})`,
                      ok: result.width === result.typedPx.width && result.height === result.typedPx.height,
                    },
                  ]
                : []),
              ...(result.typedDpi
                ? [{ label: "DPI", value: `${result.typedDpi}${result.dpiAssumed ? " (our default)" : ""}`, ok: true }]
                : []),
              ...(!requiredWidth && !requiredHeight && requiredAspectRatio
                ? [
                    {
                      label: "Aspect ratio",
                      value: `${result.width}×${result.height}px (width ÷ height ${requiredAspectRatio.toFixed(3)})`,
                      ok: matchesAspectRatio(
                        result.width,
                        result.height,
                        requiredAspectRatio
                      ),
                    },
                  ]
                : []),
              { label: "Format", value: "JPG", ok: true },
              ...(wantsFaceCheck ? [faceLine] : []),
              // No green tick beside a cross for the same face.
              ...(photoLook && !(photoLook.line.ok && (headDoubt === "missing" || headDoubt === "cut")) ? [photoLook.line] : []),
              ...(headDoubt
                ? [
                    headDoubt === "missing"
                      ? { label: "Face", value: "no single face found", ok: false }
                      : headDoubt === "cut"
                        ? { label: "Face", value: "the whole head doesn't fit", ok: false }
                        : { label: "Face", value: "not checked", ok: null },
                  ]
                : []),
              ...(asksBackground
                ? [backgroundReceiptCheck(behind, asksBackground)]
                : frameHead && !white
                ? [{ label: "Background", value: "as in your photo, not checked", ok: null }]
                : []),
            ]}
          />
          {resultNotes}
          {buttonFirst && documentNote}
          {!autoMake && downloadButtons}

          {onSignature && !asDocument && (
            <Button variant="outline" className="h-auto min-h-10 w-full flex-wrap whitespace-normal px-2 sm:w-auto sm:px-4" onClick={() => onSignature(result.blob)}>
              <PenLine className="h-4 w-4" strokeWidth={1.75} /> Make your signature here
            </Button>
          )}

          {afterDownload && result.full && afterDownload(result.full, cropFor?.source === source)}

          {!(buttonFirst && photoEdit) && nextStepCards}
        </div>
      )}
        </div>
      )}

      {buttonFirst && photoEditControls}
      {buttonFirst && photoEdit && !stale && nextStepCards}
    </div>
  );
}

/** The finished picture again, small, where it is asked to be checked. */
function ResultThumb({ url }: { url: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className="h-28 w-auto max-w-32 shrink-0 rounded border border-hairline object-contain" />
  );
}

/** A small JPEG of a large canvas, for showing on screen. */
function previewUrl(canvas: HTMLCanvasElement): string {
  const { width, height } = fitWithin(canvas, EDIT_PREVIEW_PX);
  try {
    return imageToCanvas(canvas, width, height, "#ffffff").toDataURL("image/jpeg", 0.9);
  } catch (err) {
    // Out of canvas memory: the tool still works without the small copy.
    console.warn("[resize-kb] could not draw the preview", err);
    return canvas.toDataURL("image/jpeg", 0.9);
  }
}

/** Same boxes before and after compressing, so the result doesn't move the page.
 *  Aspect-ratio sizing keeps the frame proportionate to portrait photos in narrow
 *  two-column cards while capping height on wide screens. */
const PREVIEW_BOX = "relative flex aspect-[4/5] max-h-64 w-full items-center justify-center overflow-hidden rounded-md";
const PHONE_PREVIEW_BOX = "relative flex aspect-[4/5] max-h-52 w-full items-center justify-center overflow-hidden rounded-md";
const PREVIEW_IMG = "h-full w-full rounded-md object-contain";
const PHONE_PREVIEW_IMG = "h-full w-full rounded-md object-contain";
