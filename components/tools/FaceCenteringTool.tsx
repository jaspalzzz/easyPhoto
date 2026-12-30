"use client";

import * as React from "react";
import { UNREADABLE_PICTURE } from "@/lib/imageType";
import { ensureDecodable } from "@/lib/heic";
import { Loader2, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/analytics";
import { DropFace, dropBox } from "@/components/tool/DropFace";
import { useShowOnce } from "@/components/tool/useShowOnce";
import { useGoOn } from "@/components/site/useGoOn";
import { detectFace, FaceModelLoadError } from "@/lib/faceDetection";

type Status = "centered" | "slightly-off" | "off";

/** The picture is drawn no larger than this: a phone photo at full size needs 80 MB and more. */
const DRAWN_PX = 1400;

/** Phones often send HEIC with no type at all. */
const looksLikePhoto = (file: File) => file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name);

/**
 * A screen's height for the tool, from the tap on the box until the result is there: a large
 * photo takes seconds to open, and the ad below was pushed down under the visitor's eyes
 * (0.13 at 360 x 640, 30 Dec 2026).
 */
const HOLD = "min-h-screen";

interface Analysis {
  /** What was looked at, a JPG if the choice was HEIC: the maker gets the same photo. */
  file: File;
  previewUrl: string;
  imageW: number;
  imageH: number;
  /** Face bounding box in image pixels */
  faceBox: { x: number; y: number; w: number; h: number } | null;
  faceCenterX: number | null;
  /** 0 = perfect center; 1 = fully at edge */
  offsetRatio: number | null;
  status: Status;
  rollDeg: number | null;
  faceCount: number;
}

function statusLabel(s: Status) {
  if (s === "centered") return "Face is well-centred ✓";
  if (s === "slightly-off") return "Slightly off-centre — may still be accepted";
  return "Off-centre — review before submitting";
}

/**
 * Whether the photo lies on its side. The face finder then reads a tilt near 90°, or a level
 * face squashed to less than half its height (30 Dec 2026).
 */
const isOnSide = ({ rollDeg, faceBox }: Analysis) =>
  Math.abs(rollDeg ?? 0) > 45 || (!!faceBox && faceBox.h < faceBox.w * 0.7);

function statusCls(s: Status) {
  if (s === "centered") return "text-emerald-700 dark:text-emerald-400";
  if (s === "slightly-off") return "text-amber-700 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

function barCls(s: Status) {
  if (s === "centered") return "bg-emerald-500";
  if (s === "slightly-off") return "bg-amber-400";
  return "bg-red-500";
}

export function FaceCenteringTool() {
  const [dragging, setDragging] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  /** The photo picker is open. */
  const [picking, setPicking] = React.useState(false);
  const [analysis, setAnalysis] = React.useState<Analysis | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const prevUrlRef = React.useRef<string | null>(null);

  const { goOn, note } = useGoOn(analysis);
  const answer = React.useRef<HTMLDivElement & HTMLParagraphElement>(null);
  const [pickedAt, setPickedAt] = React.useState(0);
  const showAnswer = useShowOnce(answer, pickedAt);
  React.useEffect(() => {
    if (analysis || error) showAnswer();
  }, [analysis, error, showAnswer]);
  const openPicker = () => {
    const input = inputRef.current;
    if (!input) return;
    setPicking(true);
    input.addEventListener("cancel", () => setPicking(false), { once: true });
    input.click();
  };
  // Converting a HEIC photo takes seconds: a photo chosen meanwhile is the one that counts.
  const runRef = React.useRef(0);

  React.useEffect(() => {
    track({ name: "tool_view", tool: "face-centering" });
  }, []);

  React.useEffect(() => {
    const prev = prevUrlRef.current;
    prevUrlRef.current = analysis?.previewUrl ?? null;
    if (prev && prev !== analysis?.previewUrl) URL.revokeObjectURL(prev);
  }, [analysis]);
  React.useEffect(() => {
    return () => { if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current); };
  }, []);

  // Draw overlay on canvas whenever analysis changes
  React.useEffect(() => {
    if (!analysis || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      // Sized by the markup. Everything below is in the photo's own pixels.
      ctx.setTransform(canvas.width / analysis.imageW, 0, 0, canvas.height / analysis.imageH, 0, 0);
      ctx.drawImage(img, 0, 0, analysis.imageW, analysis.imageH);

      if (analysis.faceBox) {
        const { x, y, w, h } = analysis.faceBox;
        // Face bounding box
        ctx.strokeStyle = analysis.status === "centered" ? "#10b981" : analysis.status === "slightly-off" ? "#f59e0b" : "#ef4444";
        ctx.lineWidth = Math.max(2, analysis.imageW * 0.004);
        ctx.strokeRect(x, y, w, h);

        // Face center crosshair
        const cx = x + w / 2;
        const cy = y + h / 2;
        const arm = h * 0.15;
        ctx.beginPath();
        ctx.moveTo(cx - arm, cy);
        ctx.lineTo(cx + arm, cy);
        ctx.moveTo(cx, cy - arm);
        ctx.lineTo(cx, cy + arm);
        ctx.stroke();
      }

      // Image center vertical line
      ctx.strokeStyle = "rgba(99,102,241,0.6)";
      ctx.lineWidth = Math.max(1, analysis.imageW * 0.002);
      ctx.setLineDash([analysis.imageW * 0.012, analysis.imageW * 0.009]);
      ctx.beginPath();
      ctx.moveTo(analysis.imageW / 2, 0);
      ctx.lineTo(analysis.imageW / 2, analysis.imageH);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    img.src = analysis.previewUrl;
  }, [analysis]);

  const analyse = async (picked: File) => {
    setPicking(false);
    if (!looksLikePhoto(picked)) {
      setError("Please upload a JPG or PNG image.");
      return;
    }
    const run = ++runRef.current;
    const isLatest = () => run === runRef.current;
    setPickedAt(performance.now());
    setBusy(true);
    setError(null);
    setAnalysis(null);

    let file: File;
    try {
      file = await ensureDecodable(picked);
    } catch (e) {
      if (!isLatest()) return;
      setBusy(false);
      setError(e instanceof Error ? e.message : UNREADABLE_PICTURE);
      track({ name: "tool_failure", tool: "face-centering" });
      return;
    }
    if (!isLatest()) return;

    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    }).catch(() => null);

    if (!isLatest() || !img) {
      URL.revokeObjectURL(url);
      if (!isLatest()) return;
      setBusy(false);
      setError(UNREADABLE_PICTURE);
      return;
    }

    try {
      const size = { width: img.naturalWidth, height: img.naturalHeight };
      // A model that couldn't load says nothing about the photo — surface it
      // (outer catch) instead of reporting "no face".
      const det = await detectFace(img, size, 2).catch((e: unknown) => {
        if (e instanceof FaceModelLoadError) throw e;
        return null;
      });

      if (!isLatest()) {
        URL.revokeObjectURL(url);
        return;
      }

      if (!det) {
        setAnalysis({
          file,
          previewUrl: url,
          imageW: size.width,
          imageH: size.height,
          faceBox: null,
          faceCenterX: null,
          offsetRatio: null,
          status: "off",
          rollDeg: null,
          faceCount: 0,
        });
        track({ name: "tool_success", tool: "face-centering" });
        return;
      }

      const faceCenterX = det.faceCenterX;
      const offsetRatio = Math.abs(faceCenterX / size.width - 0.5) * 2; // 0–1

      let status: Status;
      if (offsetRatio <= 0.12) status = "centered";
      else if (offsetRatio <= 0.25) status = "slightly-off";
      else status = "off";

      // Build a rough face bounding box from landmarks
      const faceH = det.chinY - det.crownY;
      const faceW = det.faceXSpan.max - det.faceXSpan.min;
      const boxW = Math.max(faceW, faceH * 0.75);
      const faceBox = {
        // Around the point the score is measured from, or the cross looks wrong.
        x: faceCenterX - boxW / 2,
        y: det.crownY,
        w: boxW,
        h: faceH,
      };

      setAnalysis({
        file,
        previewUrl: url,
        imageW: size.width,
        imageH: size.height,
        faceBox,
        faceCenterX,
        offsetRatio,
        status,
        rollDeg: det.rollDeg,
        faceCount: det.faceCount,
      });
      track({ name: "tool_success", tool: "face-centering" });
    } catch (e) {
      URL.revokeObjectURL(url);
      if (!isLatest()) return;
      setError(
        e instanceof FaceModelLoadError
          ? e.message
          : "Face analysis failed. Please try a clearer front-facing photo."
      );
      track({ name: "tool_failure", tool: "face-centering" });
    } finally {
      if (isLatest()) setBusy(false);
    }
  };

  /** To the passport photo maker, with the photo. */
  const toMaker = (file: File) =>
    void goOn("/passport-photo/", async () => {
      const { useToolStore } = await import("@/store/useToolStore");
      useToolStore.getState().setPendingFile(file);
    });

  /** To the photo resizer, with the photo. */
  const toResizer = (file: File) =>
    void goOn("/tools/resize-kb/", async () => {
      const { setWorkflowPayload } = await import("@/lib/workflowHandoff");
      setWorkflowPayload(file, file.name, { kind: "photo" });
    });

  const onInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) analyse(f);
    e.target.value = "";
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) analyse(f);
  };

  const reset = () => {
    setAnalysis(null);
    setError(null);
  };

  if (analysis) {
    const { status, faceBox, offsetRatio, rollDeg, faceCount, imageW, imageH } = analysis;
    const drawn = Math.min(1, DRAWN_PX / Math.max(imageW, imageH));
    const offsetPct = offsetRatio != null ? Math.round(offsetRatio * 50) : null;
    // Either matters more than the place of the face, and on its side there is no place to speak of.
    const onSide = isOnSide(analysis);
    const turned = onSide
      ? "This photo is on its side. Turn it first."
      : Math.abs(rollDeg ?? 0) > 10
        ? "Head is tilted. Straighten the photo."
        : null;
    const placed = !!faceBox && offsetPct != null && !onSide;
    const centred = status === "centered" && !turned;
    const centerPct = offsetRatio != null ? Math.round((1 - offsetRatio) * 100) : 0;

    return (
      <div ref={answer} className={`${HOLD} scroll-mb-28 scroll-mt-20 space-y-5`}>
        {/* Canvas overlay preview, low enough that the answer under it is on the screen too */}
        <div className="overflow-hidden rounded-xl border border-hairline bg-muted/30">
          <canvas
            ref={canvasRef}
            width={Math.max(1, Math.round(imageW * drawn))}
            height={Math.max(1, Math.round(imageH * drawn))}
            className="mx-auto block h-auto max-h-[45vh] w-auto max-w-full"
            aria-label="Face centering overlay"
          />
        </div>

        {/* Result cards */}
        <div className="space-y-3">
          {faceCount > 1 && (
            <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
              There is more than one face in this photo. We measured the larger one. Use a photo of one person only.
            </p>
          )}

          {/* Centering status */}
          <div className="rounded-xl border border-hairline p-4">
            <p className={`text-sm font-semibold ${statusCls(turned ? "off" : status)}`}>
              {faceBox ? turned ?? statusLabel(status) : "No face found"}
            </p>
            {placed && (
              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                  <span>Centering score</span>
                  <span className="font-semibold text-ink">{centerPct}/100</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div className={`h-full rounded-full transition-all ${barCls(status)}`} style={{ width: `${centerPct}%` }} />
                </div>
              </div>
            )}
          </div>

          {/* Face not detected */}
          {!faceBox && (
            <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
              No face was detected in this photo. Make sure you upload a front-facing photo with your full face visible and even lighting.
            </p>
          )}

          {/* Roll / tilt */}
          {rollDeg != null && !onSide && (
            <div className="flex items-center gap-2 rounded-xl border border-hairline px-4 py-3">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${Math.abs(rollDeg) <= 5 ? "bg-emerald-500" : Math.abs(rollDeg) <= 10 ? "bg-amber-400" : "bg-red-500"}`} />
              <p className="text-sm text-ink">
                <span className="font-medium">Head tilt: </span>
                {Math.abs(rollDeg) <= 5
                  ? `${Math.round(Math.abs(rollDeg))}°. Your eyes are level.`
                  : `${Math.round(Math.abs(rollDeg))}°. A form may ${Math.abs(rollDeg) <= 10 ? "warn about" : "refuse"} this. Straighten the photo, or take it again with your eyes level.`}
              </p>
            </div>
          )}

          {/* Offset detail */}
          {placed && status !== "centered" && (
            <div className="rounded-lg border border-amber-200/60 bg-amber-50/40 px-4 py-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
              Your face centre is about <strong>{offsetPct}% off-centre</strong>. Re-crop the photo so the face sits in the middle.
              The{" "}
              <button type="button" onClick={() => toMaker(analysis.file)} className="underline underline-offset-2">passport photo maker</button>{" "}
              crops and centres it for you.
            </div>
          )}
        </div>

        {faceBox && faceCount === 1 && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-ink">
              {onSide ? "The passport size photo page can turn it for you." : "Go on with this photo"}
            </p>
            <div className="flex flex-wrap gap-2">
              {!onSide && (
                <Button variant={centred ? "cta" : "outline"} onClick={() => toResizer(analysis.file)}>Set its size in KB</Button>
              )}
              <Button variant={centred ? "outline" : "cta"} onClick={() => toMaker(analysis.file)}>Make a passport size photo</Button>
            </div>
          </div>
        )}
        {note}

        <Button variant="outline" size="sm" onClick={reset}>
          <RefreshCcw className="mr-2 h-4 w-4" strokeWidth={1.75} />
          Analyse another photo
        </Button>
      </div>
    );
  }

  return (
    <div className={busy || picking ? `${HOLD} space-y-5` : "space-y-5"}>
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload photo to check face centering"
        onClick={openPicker}
        onKeyDown={(e) => e.key === "Enter" && openPicker()}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={busy ? `flex min-h-[180px] cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed transition-colors ${
          dragging ? "border-brand bg-brand-soft/20" : "border-hairline hover:border-brand/50"
        }` : dropBox({ over: dragging })}
      >
        <input ref={inputRef} type="file" accept="image/*,.heic,.heif" className="hidden" onChange={onInput} />
        {busy ? (
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="h-8 w-8 animate-spin text-brand" />
            <p className="text-sm font-medium text-ink">Detecting face…</p>
          </div>
        ) : (
          <DropFace
            title="Drop your photo here to check centering"
            hint="A straight-on photo with your whole head in frame · JPG or PNG"
          />
        )}
      </div>

      {error && <p ref={answer} role="alert" className="scroll-mb-40 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}

    </div>
  );
}
