"use client";

import * as React from "react";
import { Download, FileUp, Loader2, PenLine, Minimize2, Maximize2 } from "lucide-react";
import { ProcessingState } from "@/components/site/ProcessingState";
import { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";
import { Button } from "@/components/ui/button";
import { CardContent, ToolCard } from "@/components/ui/card";
import { canvasToBlob } from "@/lib/imaging";
import { ensureDecodable } from "@/lib/heic";
import { downloadBlob } from "@/lib/download";
import { formatKb } from "@/lib/utils";
import { FAINT_SIGNATURE, FILE_NOT_MADE } from "@/lib/toolWords";
import { useNumericField } from "@/components/tool/useNumericField";
import { touchedSince, useTouchWatch } from "@/components/tool/useShowOnce";
import { SignaturePad } from "./SignaturePad";
import { SignatureOverlay, type Placement } from "./SignatureOverlay";
import { signatureErrorMessage } from "@/lib/signatureErrors";
import { DropFace, dropBox } from "@/components/tool/DropFace";
import { track, deviceClass } from "@/lib/analytics";

const TOOL = "sign-image";

/** Under a KB limit the short side may shrink to this many pixels, however many the camera made. */
const SIGNED_MIN_SHORT_SIDE = 240;

/**
 * How far a signed photo may shrink to fit a KB limit. A share of its own size
 * alone stopped an 11 MP phone photo at 600 px wide and over 20 KB, while a
 * 2 MP copy of the same photo fitted.
 */
const signedMinScale = (width: number, height: number) =>
  Math.min(0.2, SIGNED_MIN_SHORT_SIDE / Math.min(width, height));

/**
 * Whether the signed image is saved as a PNG: only when the uploaded file is a
 * PNG and no KB limit is set (a KB limit needs JPG compression).
 */
export function savesAsPng(file: Pick<File, "type" | "name"> | null, limitKb: boolean): boolean {
  if (!file || limitKb) return false;
  return file.type === "image/png" || /\.png$/i.test(file.name);
}

/**
 * "Sign across the edge": white paper added around the photo so a signature
 * can run off the photo onto the paper, as forms ask when they say "sign
 * across the photo". Shares of the photo's own size.
 */
const EDGE_SIDE = 0.08;
const EDGE_BOTTOM = 0.4;

/** Room kept at the bottom of the screen for the anchor ad. */
const ANCHOR_AD_PX = 110;

/** The photo on white paper: EDGE_SIDE of its width each side, EDGE_BOTTOM of its height below. */
async function photoOnPaper(photo: HTMLImageElement): Promise<{ image: HTMLImageElement; url: string }> {
  const side = Math.round(photo.width * EDGE_SIDE);
  const bottom = Math.round(photo.height * EDGE_BOTTOM);
  const canvas = document.createElement("canvas");
  canvas.width = photo.width + side * 2;
  canvas.height = photo.height + bottom;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not acquire 2D canvas context.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(photo, side, 0);
  const url = URL.createObjectURL(await canvasToBlob(canvas, "image/jpeg", 0.95));
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
  return { image, url };
}

/**
 * Re-express a placement (percent of one frame) in another frame. `offsetX` is
 * where the photo starts inside the larger frame, in pixels; signatures keep
 * their position over the photo, clamped inside the new frame.
 */
function movePlacement(
  p: Placement,
  from: { width: number; height: number; offsetX: number },
  to: { width: number; height: number; offsetX: number }
): Placement {
  const w = (p.width / 100) * from.width;
  const h = (p.height / 100) * from.height;
  const x = (p.x / 100) * from.width - from.offsetX + to.offsetX;
  const y = (p.y / 100) * from.height;
  const width = Math.min(100, (w / to.width) * 100);
  const height = Math.min(100, (h / to.height) * 100);
  return {
    ...p,
    x: Math.min(100 - width, Math.max(0, (x / to.width) * 100)),
    y: Math.min(100 - height, Math.max(0, (y / to.height) * 100)),
    width,
    height,
  };
}

/**
 * Where a new signature goes: low on the photo and centred, so it lands below
 * the face. Across the edge, it straddles the photo's bottom. Percent of the
 * frame, which is the photo or the photo on its white paper.
 */
export function startingPlacement(
  signature: { width: number; height: number },
  photo: { width: number; height: number },
  acrossEdge: boolean,
  /** How many signatures sit in the same place already; each new one goes above. */
  already = 0,
): Placement {
  const k = Math.min((photo.width * 0.4) / signature.width, (photo.height * 0.18) / signature.height);
  const w = signature.width * k;
  const h = signature.height * k;
  const side = acrossEdge ? Math.round(photo.width * EDGE_SIDE) : 0;
  const frameW = photo.width + side * 2;
  const frameH = photo.height + (acrossEdge ? Math.round(photo.height * EDGE_BOTTOM) : 0);
  const bottom = acrossEdge ? photo.height + h / 2 : photo.height * 0.97;
  return {
    x: ((frameW - w) / 2 / frameW) * 100,
    y: (Math.max(0, bottom - h - already * h * 1.1) / frameH) * 100,
    width: (w / frameW) * 100,
    height: (h / frameH) * 100,
    rotation: 0,
  };
}

function measure(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.width, height: img.height });
    img.onerror = reject;
    img.src = url;
  });
}

function KbInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const field = useNumericField(value, onChange, { min: 5, max: 5000, kb: true });
  return (
    <input
      type="text"
      aria-label="KB limit"
      {...field}
      className="h-8 w-20 rounded-md border border-hairline-strong bg-background px-2 font-mono text-xs"
    />
  );
}

interface PlacedSignature {
  id: string;
  signatureUrl: string;
  size: { width: number; height: number };
  placement: Placement;
  /** Still where the tool put it: the visitor hasn't moved or resized it. */
  auto: boolean;
}

export function SignImageTool() {
  const [baseFile, setBaseFile] = React.useState<File | null>(null);
  const [baseImage, setBaseImage] = React.useState<HTMLImageElement | null>(null);
  // The uploaded photo; baseImage is this, or this on white paper when signing across the edge.
  const [photoImage, setPhotoImage] = React.useState<HTMLImageElement | null>(null);
  const [acrossEdge, setAcrossEdge] = React.useState(false);
  // True while the white paper is being made; a late one for another photo is dropped.
  const [edgeBusy, setEdgeBusy] = React.useState(false);
  const edgeRunRef = React.useRef(0);
  const edgeUrlRef = React.useRef<string | null>(null);
  const [limitKb, setLimitKb] = React.useState(false);
  const [maxKb, setMaxKb] = React.useState(50);
  const [savedInfo, setSavedInfo] = React.useState<string | null>(null);
  const [placements, setPlacements] = React.useState<PlacedSignature[]>([]);

  // Active signature configuration (drawn or uploaded)
  const [activeSignature, setActiveSignature] = React.useState<string | null>(null);
  const [showPad, setShowPad] = React.useState(false);
  // What the next signature does once one is on the photo; null when not choosing one.
  const [choosing, setChoosing] = React.useState<"change" | "add" | null>(null);
  const [signatureBusy, setSignatureBusy] = React.useState(false);
  const [signatureFaint, setSignatureFaint] = React.useState(false);
  // The signature last placed, moved or resized: the one "Change" swaps.
  const lastTouchedRef = React.useRef<string | null>(null);
  const [signatureError, setSignatureError] = React.useState<string | null>(null);

  // App UI states
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [exportedBlob, setExportedBlob] = React.useState<Blob | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  // Tracks the current base-image object URL so it can be revoked at the right time
  const baseObjectUrlRef = React.useRef<string | null>(null);

  const frameRef = React.useRef<HTMLDivElement>(null);
  const workRef = React.useRef<HTMLDivElement>(null);
  // Set when a signature has just been put on the photo, so it is shown.
  const showPhotoRef = React.useRef(false);
  // Changes with every photo; a signature read for an earlier one is dropped.
  const photoRunRef = React.useRef(0);
  // The photo in use, for a signature that is still being read when it changes.
  const latestRef = React.useRef({ photoImage, acrossEdge, choosing });
  React.useLayoutEffect(() => {
    latestRef.current = { photoImage, acrossEdge, choosing };
  });

  // On a phone the next step (the signature, then Save) sits below the photo,
  // under the fold or the ad there, and the signature is made out of the
  // photo's sight. Bring the photo to the top when either is off screen.
  const showWork = () => {
    const frame = frameRef.current;
    if (!frame) return;
    const next = document.getElementById("image-signer-create-sig-btn") ?? document.getElementById("image-signer-save-btn");
    const nextBottom = next?.getBoundingClientRect().bottom ?? 0;
    const { top, bottom } = frame.getBoundingClientRect();
    const hidden = top < 64 || Math.max(bottom, nextBottom) > window.innerHeight - ANCHOR_AD_PX;
    // Beside the photo on laptops, the buttons start above it: show both.
    const sideBySide = window.matchMedia("(min-width: 768px)").matches;
    if (hidden) (sideBySide ? workRef.current : frame)?.scrollIntoView({ block: "start" });
  };
  // The panel's buttons give way to others when pressed: the drawing box opened below a
  // small phone's screen, and the keyboard was thrown to the top of the page.
  const panelRef = React.useRef<HTMLDivElement>(null);
  const panelMode = showPad ? "pad" : choosing;
  const shownModeRef = React.useRef(panelMode);
  React.useEffect(() => {
    if (shownModeRef.current === panelMode) return;
    shownModeRef.current = panelMode;
    // A signature that has just landed is shown below, with its photo.
    if (showPhotoRef.current) return;
    panelRef.current?.focus({ preventScroll: true });
    panelRef.current?.scrollIntoView({ block: "nearest" });
  }, [panelMode]);

  const pickedAtRef = React.useRef(0);
  useTouchWatch();
  React.useEffect(() => {
    if (photoImage && !touchedSince(pickedAtRef.current)) showWork();
  }, [photoImage]);
  React.useEffect(() => {
    if (!showPhotoRef.current || placements.length === 0) return;
    showPhotoRef.current = false;
    showWork();
    const groups = frameRef.current?.querySelectorAll<HTMLElement>('[role="group"]');
    groups?.[groups.length - 1]?.focus({ preventScroll: true });
  }, [placements]);

  React.useEffect(() => {
    track({ name: "tool_view", tool: TOOL });
  }, []);

  // Clean up object URLs on unmount
  React.useEffect(() => {
    return () => {
      for (const ref of [baseObjectUrlRef, edgeUrlRef]) {
        if (ref.current) {
          URL.revokeObjectURL(ref.current);
          ref.current = null;
        }
      }
    };
  }, []);

  const toggleAcrossEdge = async (on: boolean) => {
    if (!photoImage) return;
    const side = Math.round(photoImage.width * EDGE_SIDE);
    const plain = { width: photoImage.width, height: photoImage.height, offsetX: 0 };
    const run = ++edgeRunRef.current;
    // Tick the box at once; building the paper image is async.
    setAcrossEdge(on);
    try {
      if (on) {
        setEdgeBusy(true);
        const { image, url } = await photoOnPaper(photoImage);
        if (run !== edgeRunRef.current) {
          URL.revokeObjectURL(url);
          return;
        }
        if (edgeUrlRef.current) URL.revokeObjectURL(edgeUrlRef.current);
        edgeUrlRef.current = url;
        const paper = { width: image.width, height: image.height, offsetX: side };
        setPlacements((prev) =>
          prev.map((sig, i) => ({
            ...sig,
            placement: sig.auto
              ? startingPlacement(sig.size, photoImage, true, i)
              : movePlacement(sig.placement, plain, paper),
          })),
        );
        setBaseImage(image);
      } else {
        const paper = { width: photoImage.width + side * 2, height: baseImage?.height ?? photoImage.height, offsetX: side };
        setPlacements((prev) =>
          prev.map((sig, i) => ({
            ...sig,
            placement: sig.auto
              ? startingPlacement(sig.size, photoImage, false, i)
              : movePlacement(sig.placement, paper, plain),
          })),
        );
        setBaseImage(photoImage);
      }
      setExportedBlob(null);
      setSavedInfo(null);
    } catch (err) {
      if (run !== edgeRunRef.current) return;
      setAcrossEdge(!on);
      console.error("[sign-image] could not add the paper margin", err);
      setError("Couldn't add the paper around this photo. Try again, or use a smaller image.");
    } finally {
      if (run === edgeRunRef.current) setEdgeBusy(false);
    }
  };

  const onFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      loadFile(e.target.files[0]);
    }
  };

  const loadFile = async (file: File) => {
    const isImg = file.type.startsWith("image/") || /\.(heic|heif|jpg|jpeg|png|webp)$/i.test(file.name);
    if (!isImg) {
      setError("Please select a valid image file (JPG, PNG, WebP, HEIC).");
      return;
    }
    pickedAtRef.current = performance.now();
    setError(null);
    setBusy(true);
    setPlacements([]);
    photoRunRef.current += 1;
    edgeRunRef.current += 1;
    setEdgeBusy(false);
    setExportedBlob(null);
    setSavedInfo(null);
    setBaseFile(file);
    track({ name: "tool_start", tool: TOOL, device: deviceClass() });
    try {
      const decodable = await ensureDecodable(file);
      
      // Revoke any previous base image object URL before creating a new one
      if (baseObjectUrlRef.current) {
        URL.revokeObjectURL(baseObjectUrlRef.current);
        baseObjectUrlRef.current = null;
      }
      const objectUrl = URL.createObjectURL(decodable);
      baseObjectUrlRef.current = objectUrl;

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.src = objectUrl;
        image.onload = () => {
          resolve(image);
        };
        image.onerror = (err) => {
          URL.revokeObjectURL(objectUrl);
          baseObjectUrlRef.current = null;
          reject(err);
        };
      });
      
      setBaseImage(img);
      setPhotoImage(img);
      setAcrossEdge(false);
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Could not read that image. Ensure it is not corrupted.");
      setBaseFile(null);
      track({ name: "tool_failure", tool: TOOL, device: deviceClass(), reason: "decode" });
    } finally {
      setBusy(false);
    }
  };

  const newSignature = (
    signatureUrl: string,
    size: { width: number; height: number },
    photo: { width: number; height: number },
    across: boolean,
    already: number,
  ): PlacedSignature => ({
    id: Math.random().toString(36).substring(2, 9),
    signatureUrl,
    size,
    placement: startingPlacement(size, photo, across, already),
    auto: true,
  });

  /** Puts a signature on the photo: the first one, another, or in place of the current one. */
  const placeSignature = async (url: string, faint = false) => {
    const run = photoRunRef.current;
    try {
      const size = await measure(url);
      const { photoImage: photo, acrossEdge: across, choosing: mode } = latestRef.current;
      if (!photo || run !== photoRunRef.current) return;
      setPlacements((prev) => {
        const touched = prev.findIndex((sig) => sig.id === lastTouchedRef.current);
        const at = touched >= 0 ? touched : prev.length - 1;
        const old = mode === "change" ? prev[at] : undefined;
        if (!old) return [...prev, newSignature(url, size, photo, across, prev.length)];
        // Same centre and height; a different signature has a different width.
        const next = newSignature(url, size, photo, across, at);
        if (!old.auto) {
          const { x, y, width, height, rotation } = old.placement;
          const p = next.placement;
          const k = Math.min(height / p.height, 100 / p.width);
          const w = p.width * k;
          const h = p.height * k;
          next.auto = false;
          next.placement = {
            x: Math.min(100 - w, Math.max(0, x + (width - w) / 2)),
            y: Math.min(100 - h, Math.max(0, y + (height - h) / 2)),
            width: w,
            height: h,
            rotation,
          };
        }
        return prev.map((sig, i) => (i === at ? next : sig));
      });
      setSignatureFaint(faint);
      setActiveSignature(url);
      setShowPad(false);
      setChoosing(null);
      setExportedBlob(null);
      setSavedInfo(null);
      showPhotoRef.current = true;
    } catch (err) {
      console.error("[sign-image] could not place the signature", err);
      setSignatureError("This signature couldn't be placed. Try again.");
    }
  };

  const onSignatureFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const run = photoRunRef.current;
    setSignatureBusy(true);
    setSignatureError(null);
    try {
      const { signatureFromPhoto } = await import("@/lib/signatureUpload");
      const { url, faint } = await signatureFromPhoto(file);
      if (run === photoRunRef.current) await placeSignature(url, faint);
    } catch (err) {
      console.error("[sign-image] could not read the signature", err);
      setSignatureError(signatureErrorMessage(err));
    } finally {
      // So the same file can be picked again.
      input.value = "";
      setSignatureBusy(false);
    }
  };

  const updatePlacement = (sigId: string, next: Placement) => {
    lastTouchedRef.current = sigId;
    setPlacements((prev) =>
      prev.map((sig) => {
        if (sig.id !== sigId) return sig;
        const { x, y, width } = sig.placement;
        // The overlay sets the height when it first draws; that isn't a move.
        const moved = next.x !== x || next.y !== y || next.width !== width;
        return { ...sig, placement: next, auto: sig.auto && !moved };
      }),
    );
    setExportedBlob(null);
    setSavedInfo(null);
  };

  const deleteSignature = (sigId: string) => {
    setPlacements((prev) => prev.filter((sig) => sig.id !== sigId));
    setExportedBlob(null);
    setSavedInfo(null);
  };

  const runExport = async () => {
    if (!baseImage || busy) return;
    setBusy(true);
    setError(null);

    try {
      const canvas = document.createElement("canvas");
      canvas.width = baseImage.width;
      canvas.height = baseImage.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not acquire 2D canvas context.");

      // A PNG comes back as a PNG with its transparency, unless the KB limit
      // asks for compression (JPG). Everything else is a JPG on white.
      const keepPng = savesAsPng(baseFile, limitKb);
      if (!keepPng) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      // Draw base image at full scale
      ctx.drawImage(baseImage, 0, 0);

      // Superimpose all placed signatures
      for (const sig of placements) {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.src = sig.signatureUrl;
          image.onload = () => resolve(image);
          image.onerror = (err) => reject(err);
        });

        // Convert percentage bounds to original high-res pixel bounds
        const x = (sig.placement.x / 100) * canvas.width;
        const y = (sig.placement.y / 100) * canvas.height;
        const w = (sig.placement.width / 100) * canvas.width;
        const h = (sig.placement.height / 100) * canvas.height;
        const rotation = sig.placement.rotation ?? 0;

        if (rotation) {
          // Rotate around the placement's centre, matching the on-screen
          // CSS `transform: rotate()` (which spins about the box centre).
          const cx = x + w / 2;
          const cy = y + h / 2;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate((rotation * Math.PI) / 180);
          ctx.drawImage(img, -w / 2, -h / 2, w, h);
          ctx.restore();
        } else {
          ctx.drawImage(img, x, y, w, h);
        }
      }

      let blob: Blob;
      if (limitKb) {
        // Loaded on demand: most people save without a KB limit.
        const { compressToCap } = await import("@/lib/compress");
        const res = await compressToCap(canvas, maxKb, { minScale: signedMinScale(canvas.width, canvas.height) });
        blob = res.blob;
        setSavedInfo(
          res.underCap
            ? `Saved at ${res.width} × ${res.height} px, ${formatKb(res.bytes)}.` +
                (res.qualityReduced ? ` Quality was reduced to fit ${maxKb} KB. Check that it is still sharp.` : "")
            : `This couldn't be brought under ${maxKb} KB (it's ${formatKb(res.bytes)}). Try a higher KB limit.`
        );
      } else {
        blob = await canvasToBlob(canvas, keepPng ? "image/png" : "image/jpeg", 0.95);
        setSavedInfo(null);
      }
      const baseName = baseFile?.name.replace(/\.[^/.]+$/, "") || "signed-image";
      setExportedBlob(blob);
      track({ name: "tool_success", tool: TOOL, device: deviceClass() });
      downloadBlob(blob, `${baseName}-signed.${keepPng ? "png" : "jpg"}`, TOOL);
    } catch (err) {
      console.error(err);
      setError(FILE_NOT_MADE);
      track({ name: "tool_failure", tool: TOOL, device: deviceClass(), reason: "render" });
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    photoRunRef.current += 1;
    edgeRunRef.current += 1;
    setEdgeBusy(false);
    setSignatureFaint(false);
    setShowPad(false);
    setChoosing(null);
    setSignatureError(null);
    if (baseObjectUrlRef.current) {
      URL.revokeObjectURL(baseObjectUrlRef.current);
      baseObjectUrlRef.current = null;
    }
    if (edgeUrlRef.current) {
      URL.revokeObjectURL(edgeUrlRef.current);
      edgeUrlRef.current = null;
    }
    setBaseFile(null);
    setBaseImage(null);
    setPhotoImage(null);
    setAcrossEdge(false);
    setSavedInfo(null);
    setPlacements([]);
    setError(null);
    setExportedBlob(null);
  };

  const choosingNow = placements.length === 0 || choosing !== null;
  // Save keeps one place above this box, and the box is as tall with a signature
  // as without one, so nothing jumps when the signature lands.
  const signaturePanel = (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="group"
      aria-labelledby="image-signer-panel-title"
      className="min-h-[13.5rem] scroll-mb-28 scroll-mt-20 space-y-3 rounded-md border border-hairline bg-paper p-4 outline-none"
    >
      <span id="image-signer-panel-title" className="text-xs font-semibold eyebrow uppercase tracking-wider text-brand block">
        {placements.length === 0 ? "Add your signature" : "Your signature"}
      </span>
      {signatureError && (
        <p role="alert" className="border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-xs text-destructive">
          {signatureError}
        </p>
      )}
      {showPad ? (
        <SignaturePad
          onSignatureReady={(url, faint) => void placeSignature(url, faint)}
          onCancel={() => {
            setShowPad(false);
            setChoosing(null);
          }}
        />
      ) : choosingNow ? (
        <div className="space-y-2">
          <label className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-cta px-3 text-sm font-semibold text-cta-foreground hover:bg-cta/90 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand">
            <input
              id="image-signer-sig-file-input"
              type="file"
              accept="image/*,.heic,.heif"
              className="sr-only"
              onChange={onSignatureFile}
              aria-disabled={signatureBusy}
              onClick={(e) => {
                if (signatureBusy) e.preventDefault();
              }}
            />
            {signatureBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
            {signatureBusy ? "Cleaning up your signature…" : "Upload signature photo"}
          </label>
          <Button
            id="image-signer-create-sig-btn"
            variant="outline"
            className="h-11 w-full"
            disabled={signatureBusy}
            onClick={() => {
              setSignatureError(null);
              setShowPad(true);
            }}
          >
            <PenLine className="h-4 w-4" /> Draw signature
          </Button>
          {placements.length === 0 && activeSignature && (
            <Button variant="outline" className="h-11 w-full" disabled={signatureBusy} onClick={() => void placeSignature(activeSignature)}>
              Use my last signature
            </Button>
          )}
          {placements.length > 0 && (
            <Button variant="ghost" className="h-11 w-full" onClick={() => setChoosing(null)}>
              Cancel
            </Button>
          )}
          {placements.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Sign on plain white paper and photograph just the paper. We&apos;ll cut out the signature.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Drag the signature to move it. Drag the dot at its corner to resize it.</p>
          {signatureFaint && (
            <p role="status" className="text-xs text-amber-700 dark:text-amber-300">
              {FAINT_SIGNATURE}
            </p>
          )}
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="h-10 flex-1" onClick={() => setChoosing("change")}>
              {placements.length > 1 ? "Change last one" : "Change"}
            </Button>
            <Button variant="outline" size="sm" className="h-10 flex-1" onClick={() => setChoosing("add")}>
              Add another
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <ToolCard bare={!baseFile && !busy}>
      <CardContent className="space-y-5 p-6">
        {/* Upload Zone */}
        {!baseFile && !busy && (
          <div
            id="image-signer-dropzone"
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              e.currentTarget.dataset.dragging = "1";
            }}
            onDragLeave={(e) => {
              delete e.currentTarget.dataset.dragging;
            }}
            onDropCapture={(e) => {
              delete e.currentTarget.dataset.dragging;
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                loadFile(e.dataTransfer.files[0]);
              }
            }}
            className={dropBox()}
          >
            <DropFace
              title="Select photo or document image, or drop it here"
              hint="The photo or page you want to sign · JPG, PNG, WebP or HEIC"
            />
            <input
              id="image-signer-file-input"
              ref={fileInputRef}
              type="file"
              accept="image/*,.heic,.heif"
              className="hidden"
              onChange={onFileSelect}
            />
          </div>
        )}

        {error && (
          <p className="border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive">
            {error}
          </p>
        )}

        {baseFile && baseImage && (
          <div ref={workRef} className="grid scroll-mt-20 grid-cols-1 gap-6 md:grid-cols-[1fr_280px]">
            {/* Left Column: Interactive Image Frame */}
            <div className="space-y-4">
              <div className="border-b border-hairline pb-2.5">
                <h4 className="font-semibold text-sm truncate max-w-sm" title={baseFile.name}>
                  {baseFile.name}
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Dimensions: {baseImage.width}×{baseImage.height}px
                </p>
              </div>

              {/* Viewport Frame */}
              <div ref={frameRef} className="flex scroll-mt-20 justify-center rounded-md border border-hairline bg-accent/5 p-2 sm:p-4">
                <div
                  ref={containerRef}
                  className="relative inline-block border border-hairline shadow bg-white select-none"
                >
                  <img
                    src={baseImage.src}
                    alt="Document Base"
                    className="block max-h-[min(400px,45svh)] w-auto md:max-h-[400px] object-contain pointer-events-none"
                    draggable={false}
                  />

                  {/* Render Placed Signature Overlays */}
                  {placements.map((sig) => (
                    <SignatureOverlay
                      key={sig.id}
                      signatureUrl={sig.signatureUrl}
                      placement={sig.placement}
                      parentRef={containerRef}
                      allowRotation
                      onPlacementChange={(p) => updatePlacement(sig.id, p)}
                      onDelete={() => deleteSignature(sig.id)}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Signature Controls */}
            <div className="space-y-4">
              {/* Reset or Save Actions */}
              <div className="flex gap-2">
                <Button id="image-signer-reset-btn" variant="outline" className="h-11 flex-1" onClick={reset} disabled={busy}>
                  Reset
                </Button>
                {/* Not disabled while it saves: that takes the keyboard's place away. */}
                <Button id="image-signer-save-btn" variant="cta" className="h-11 flex-1 aria-disabled:opacity-50" onClick={runExport} aria-disabled={busy} disabled={edgeBusy || placements.length === 0}>
                  <Download className="h-4 w-4" /> Download {savesAsPng(baseFile, limitKb) ? "PNG" : "JPG"}
                </Button>
              </div>
              {signaturePanel}
              <div className="space-y-2 rounded-md border border-hairline bg-paper p-3 text-xs">
                <label className="flex items-start gap-2">
                  <input
                    id="image-signer-across-edge"
                    type="checkbox"
                    checked={acrossEdge}
                    onChange={(e) => toggleAcrossEdge(e.target.checked)}
                    disabled={busy || edgeBusy}
                    className="mt-0.5 h-4 w-4"
                  />
                  <span>
                    <span className="font-semibold text-foreground">Sign across the edge</span>
                    <span className="mt-0.5 block text-muted-foreground">
                      Adds white paper below and beside the photo, so the signature can run off
                      the photo onto the paper.
                    </span>
                  </span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={limitKb}
                      onChange={(e) => {
                        setLimitKb(e.target.checked);
                        setSavedInfo(null);
                      }}
                      className="h-4 w-4"
                    />
                    Keep the file under
                  </label>
                  {limitKb && (
                    <>
                      <KbInput value={maxKb} onChange={setMaxKb} />
                      <span className="text-muted-foreground">KB</span>
                    </>
                  )}
                </div>
                {savedInfo && (
                  <p role="status" className="text-muted-foreground">
                    {savedInfo}
                  </p>
                )}
              </div>

              {exportedBlob && (
                <WorkflowNextSteps
                  getBlob={async () => {
                    if (!exportedBlob) throw new Error("No output");
                    return exportedBlob;
                  }}
                  filename={`${baseFile?.name.replace(/\.[^/.]+$/, "") || "signed-image"}-signed.${exportedBlob?.type === "image/png" ? "png" : "jpg"}`}
                  assetKind="image"
                  steps={[
                    {
                      slug: "resize-kb",
                      label: "Compress to KB",
                      hint: "Hit exact file size limits for exam and visa portals",
                      icon: <Minimize2 className="h-4 w-4" strokeWidth={1.75} />,
                    },
                    {
                      slug: "resize-dimensions",
                      label: "Resize Dimensions",
                      hint: "Scale the signed photo to exact pixel dimensions",
                      icon: <Maximize2 className="h-4 w-4" strokeWidth={1.75} />,
                    },
                  ]}
                />
              )}

            </div>
          </div>
        )}

        {busy && <ProcessingState label="Loading…" />}
      </CardContent>
    </ToolCard>
  );
}
