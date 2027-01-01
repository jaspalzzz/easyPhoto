"use client";

import * as React from "react";
import {
  RotateCcw,
  AlertCircle,
  SlidersHorizontal,
  Crop,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CropMarks } from "@/components/site/CropMarks";
import { type ScanStep } from "@/components/site/ScanProgress";
import { CutoutProgress } from "./CutoutProgress";
import { Uploader } from "./Uploader";
import { LazyEditor, preloadEditor } from "./LazyEditor";
import { useShowOnce } from "@/components/tool/useShowOnce";
import { loadLastPhoto, photoLeftHere, photoOnPage, WORKFLOW_PHOTO_KINDS } from "@/lib/workflowHandoff";
import { CompliancePanel, neededBackground, PhotoWarnings } from "./CompliancePanel";
import { ExportPanel } from "./ExportPanel";
import { useToolStore } from "@/store/useToolStore";
import {
  effectivePrintMm,
  isProductionReady,
  renderSpec,
  type CountrySpec,
} from "@/lib/countrySpecs";
import { cropToFile } from "@/lib/cropToFile";
import { nextPaint } from "@/lib/nextPaint";
import type { TurnedPhoto } from "@/lib/uprightTurns";
import { SidewaysNote } from "./SidewaysNote";
import type { CropRect } from "@/lib/headPositioning";
import { CONNECTION_LOST } from "@/lib/loadError";
import { PHOTO_NOT_TURNED } from "@/lib/toolWords";
import { track } from "@/lib/analytics";

/**
 * Seed a centered, aspect-locked crop box for the no-face recovery cropper.
 * No landmarks exist yet (detection failed), so we just frame the middle of
 * the photo and let the user drag it onto their head and shoulders.
 */
function recoveryCropSeed(
  size: { width: number; height: number },
  aspect: number
): CropRect {
  let sh = size.height * 0.85;
  let sw = sh * aspect;
  if (sw > size.width * 0.9) {
    sw = size.width * 0.9;
    sh = sw / aspect;
  }
  return { sx: (size.width - sw) / 2, sy: (size.height - sh) / 2, sw, sh };
}

const STATUS_LABEL: Record<string, string> = {
  loading: "Reading your photo…",
  detecting: "Detecting face landmarks…",
  segmenting: "Removing background…",
  rendering: "Cropping and scaling…",
};

const MAKER_STEPS: ScanStep[] = [
  { key: "loading",    label: "Reading photo"        },
  { key: "detecting",  label: "Detecting face"       },
  { key: "segmenting", label: "Removing background"  },
  { key: "rendering",  label: "Cropping & sizing"    },
];

const LastPhoto = React.lazy(loadLastPhoto);

/**
 * The embeddable tool, pre-set to one country. Used on each /[country] page.
 */
export function PhotoTool({ spec }: { spec: CountrySpec }) {
  React.useEffect(() => {
    track({ name: "tool_view", tool: "passport-photo" });
  }, []);
  const {
    status,
    error,
    errorKind,
    print,
    digital,
    composite,
    compositeUrl,
    sourceUrl,
    sourceImage,
    sourceSize,
    sourceFile,
    segmented,
    segmentationFailed,
    turns,
    setSpec,
    processFile,
    applyManualCrop,
    recomputeAuto,
    reset,
    brightness,
    contrast,
    setLight,
    manualCrop,
    rebuilding,
  } = useToolStore();
  const manual = manualCrop !== null;
  const downloadRow = React.useRef<HTMLDivElement>(null);
  const [pickedAt, setPickedAt] = React.useState(0);
  const showDownload = useShowOnce(downloadRow, pickedAt);
  const progress = React.useRef<HTMLDivElement>(null);
  const showProgress = useShowOnce(progress, pickedAt);
  /** The photo on the page as the visitor chose it, once they have turned it. */
  const [turned, setTurned] = React.useState<TurnedPhoto | null>(null);
  const pick = (file: File, from: TurnedPhoto | null = null) => {
    setPickedAt(performance.now());
    setTurned(from);
    void processFile(file);
  };
  /** No face was found: looks again, at the part the visitor boxed. */
  const retryInside = async (crop: CropRect) => {
    if (!sourceImage || !sourceSize) return;
    try {
      pick(await cropToFile(sourceImage, sourceSize, crop, sourceFile?.name));
    } catch (err) {
      console.warn("[maker] could not crop the photo", err);
      useToolStore.setState({ status: "error", errorKind: "error", error: (err as Error).message });
    }
  };

  const turnIt = async () => {
    if (!sourceImage || !sourceSize || !sourceFile) return;
    // At once: a large photo takes seconds to turn on a slow phone.
    setPickedAt(performance.now());
    useToolStore.setState({ status: "loading" });
    try {
      const [{ turnOn, turnPhoto, turnsToUpright }] = await Promise.all([import("@/lib/makerChecks"), nextPaint()]);
      const measured = status === "error" ? await turnsToUpright(sourceImage, sourceSize, null) : turns;
      const next = turnOn(turned, sourceFile, measured);
      const file = await turnPhoto(next, turned ? undefined : { image: sourceImage, size: sourceSize });
      // Another photo was chosen meanwhile, or none.
      if (useToolStore.getState().sourceFile === sourceFile) pick(file, next);
    } catch (err) {
      console.warn("[maker] could not turn the photo", err);
      if (useToolStore.getState().sourceFile !== sourceFile) return;
      useToolStore.setState({ status: "error", errorKind: "error", error: PHOTO_NOT_TURNED });
    }
  };

  React.useEffect(() => (sourceFile ? photoOnPage(sourceFile, WORKFLOW_PHOTO_KINDS) : undefined), [sourceFile]);

  const left = status === "idle" ? photoLeftHere(WORKFLOW_PHOTO_KINDS) : null;

  const [editing, setEditing] = React.useState(false);
  // Toggles the inline cropper inside the no-face recovery panel.
  const [recovering, setRecovering] = React.useState(false);
  const [editorFailed, setEditorFailed] = React.useState(false);
  /** Opens or closes the crop box: over the result, or over a photo without a face. */
  const showEditor = (open: boolean) => {
    setEditorFailed(false);
    if (status === "error") setRecovering(open);
    else setEditing(open);
  };
  const editorLost = () => {
    showEditor(false);
    setEditorFailed(true);
  };

  // On a phone the button that opens the crop box ends up below it, with the box off the
  // screen (30 Dec 2026).
  const cropBox = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (editing || recovering) cropBox.current?.scrollIntoView({ block: "nearest" });
  }, [editing, recovering]);

  // Brightness/contrast sliders: the store setter triggers a full preset
  // rebuild (Pica resize + re-encode), far too heavy to run per drag tick.
  // Render from local state for an instant thumb, push to the store only
  // after the user pauses.
  const [liveBrightness, setLiveBrightness] = React.useState(brightness);
  const [liveContrast, setLiveContrast] = React.useState(contrast);
  const adjustTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => setLiveBrightness(brightness), [brightness]);
  React.useEffect(() => setLiveContrast(contrast), [contrast]);
  React.useEffect(
    () => () => {
      if (adjustTimer.current) clearTimeout(adjustTimer.current);
    },
    []
  );
  // Always both values: with one of them, moving the second slider within the pause
  // dropped the first, and Download waited for it for good.
  const pushLight = (nextBrightness: number, nextContrast: number) => {
    setLiveBrightness(nextBrightness);
    setLiveContrast(nextContrast);
    if (adjustTimer.current) clearTimeout(adjustTimer.current);
    adjustTimer.current = setTimeout(() => setLight(nextBrightness, nextContrast), 180);
  };

  React.useEffect(() => {
    setSpec(spec);
    // If the user picked a photo in the hero, process it now (one-click start).
    const { pendingFile, setPendingFile, processFile: run } =
      useToolStore.getState();
    if (pendingFile) {
      setPendingFile(null);
      setPickedAt(performance.now());
      void run(pendingFile);
    }
    return () => reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec.id]);

  const busy =
    status === "loading" ||
    status === "detecting" ||
    status === "segmenting" ||
    status === "rendering";
  // A photo picked on another page arrives with this one, which opens at its top.
  React.useEffect(() => {
    if (busy) showProgress();
  }, [busy, showProgress]);

  // A crop box belongs to the photo it was opened for, and closes with it.
  React.useEffect(() => {
    if (status !== "error") setRecovering(false);
    if (status !== "ready") setEditing(false);
    if (status === "loading") setEditorFailed(false);
    if (status === "ready" || status === "error") preloadEditor();
  }, [status]);

  const ready = status === "ready" && print && digital;
  const blocked = !isProductionReady(spec);
  const photoMm = effectivePrintMm(spec);

  const handleApply = async (crop: CropRect, moved: boolean) => {
    // Only looked: the box can't always show the automatic crop to the pixel.
    if (moved) await applyManualCrop(crop);
    setEditing(false);
  };

  const handleResetAuto = async () => {
    await recomputeAuto();
  };

  return (
    <div className="panel">
      <div className="space-y-6 p-5 sm:p-6">
        {blocked && (
          <div className="border-l-2 border-amber-500 bg-amber-50/60 py-2.5 pl-3 pr-2 text-sm leading-relaxed text-amber-900">
            <strong>Specs pending verification.</strong> {spec.label}&apos;s
            requirements aren&apos;t yet confirmed against the official portal.
            You can preview the crop, but don&apos;t rely on this output for a
            real submission yet.
          </div>
        )}

        {!blocked && spec.advisory && (
          <div className="border-l-2 border-brand bg-brand-soft/50 py-2.5 pl-3 pr-2 text-sm leading-relaxed text-foreground">
            <strong>Before you submit:</strong> {spec.advisory}
          </div>
        )}

        {status === "idle" && (
          <div>
            {left && (
              <React.Suspense fallback={null}>
                <LastPhoto file={left} photo onFile={pick} />
              </React.Suspense>
            )}
            <Uploader onFile={pick} disabled={busy} allowCamera />
          </div>
        )}

        {busy && (
          <div ref={progress} className="scroll-mb-24 scroll-mt-24">
            <CutoutProgress
              label={STATUS_LABEL[status] ?? "Processing…"}
              cuttingOut={status === "segmenting"}
              thumbnailUrl={sourceUrl}
              steps={MAKER_STEPS}
              activeKey={status}
            />
          </div>
        )}

        {status === "error" && (
          <div className="space-y-4">
            <div className="flex items-start gap-2 border-l-2 border-destructive bg-destructive/5 py-2.5 pl-3 pr-2 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>

            {errorKind === "no-face" && sourceUrl && sourceSize ? (
              recovering ? (
                <div ref={cropBox} className="scroll-mb-28 scroll-mt-20 space-y-2">
                  <p className="text-sm text-muted-foreground">
                    Drag the box over your head and shoulders, then apply —
                    we&apos;ll re-detect on the cropped photo.
                  </p>
                  <LazyEditor
                    src={sourceUrl}
                    aspectRatio={photoMm.width / photoMm.height}
                    initialCrop={recoveryCropSeed(
                      sourceSize,
                      photoMm.width / photoMm.height
                    )}
                    onApply={async (crop) => {
                      setRecovering(false);
                      await retryInside(crop);
                    }}
                    onCancel={() => showEditor(false)}
                    onFailed={editorLost}
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex justify-center rounded-md border border-hairline bg-paper p-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={sourceUrl}
                      alt="The photo you uploaded"
                      className="max-h-[260px] w-auto rounded ring-1 ring-hairline-strong"
                    />
                  </div>
                  {editorFailed && <p role="alert" className="text-sm text-destructive">{CONNECTION_LOST}</p>}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="cta" onClick={() => showEditor(true)}>
                      <Crop className="h-4 w-4" /> Crop to your face &amp; retry
                    </Button>
                    <Button variant="outline" onClick={reset}>
                      <RotateCcw className="h-4 w-4" /> Try another photo
                    </Button>
                  </div>
                  <SidewaysNote again={!!turned} onTurn={turnIt} />
                </div>
              )
            ) : errorKind === "timeout" && sourceFile ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="cta" onClick={() => pick(sourceFile, turned)}>
                  <RotateCcw className="h-4 w-4" /> Retry
                </Button>
                <Button variant="outline" onClick={reset}>
                  <RotateCcw className="h-4 w-4" /> Try another photo
                </Button>
              </div>
            ) : (
              <Button variant="outline" onClick={reset}>
                <RotateCcw className="h-4 w-4" /> Try another photo
              </Button>
            )}
          </div>
        )}

        {ready && (
          <div className="space-y-4">
            <div className="grid gap-6 md:grid-cols-2">
              <div className="min-w-0 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">
                    {editing ? "Adjust crop" : "Result preview"}
                  </h3>
                  <Button variant="ghost" size="sm" onClick={reset}>
                    <RotateCcw className="h-4 w-4" /> New photo
                  </Button>
                </div>

                {editing ? (
                  <div ref={cropBox} className="scroll-mb-28 scroll-mt-20">
                    <LazyEditor
                      src={compositeUrl ?? sourceUrl ?? print!.previewUrl}
                      aspectRatio={photoMm.width / photoMm.height}
                      initialCrop={print!.result.crop}
                      guideFor={renderSpec(spec)}
                      surround={compositeUrl ? spec.background.hex : undefined}
                      onApply={handleApply}
                      onCancel={() => showEditor(false)}
                      onFailed={editorLost}
                    />
                  </div>
                ) : (
                  <>
                    <div className="relative flex justify-center rounded-md border border-hairline bg-paper p-5 sm:p-6">
                      <CropMarks size={16} inset={8} />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={print!.previewUrl}
                        alt={`${spec.label} passport photo preview`}
                        className="h-auto w-[min(100%,calc(280px*var(--shape)))] ring-1 ring-hairline-strong sm:w-[min(100%,calc(360px*var(--shape)))]"
                        onLoad={showDownload}
                        // Full height before the picture has loaded, or all below it jumps.
                        style={{
                          aspectRatio: `${photoMm.width} / ${photoMm.height}`,
                          "--shape": photoMm.width / photoMm.height,
                        } as React.CSSProperties}
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <p className="spec normal-case tracking-[0.06em]">
                        {photoMm.width}×{photoMm.height}mm ·{" "}
                        {segmented
                          ? "background replaced"
                          : "original background"}
                        {manual ? " · adjusted" : ""}
                      </p>
                      <div className="flex gap-1">
                        {manual && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={handleResetAuto}
                          >
                            <Crop className="h-4 w-4" /> Auto
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => showEditor(true)}
                        >
                          <SlidersHorizontal className="h-4 w-4" /> Fine-tune
                        </Button>
                      </div>
                    </div>
                    {editorFailed && <p role="alert" className="text-sm text-destructive">{CONNECTION_LOST}</p>}

                    {/* Folded: few photos need it, and open it pushed Download off the screen. */}
                    <details className="rounded-md border border-hairline bg-paper px-3.5">
                      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
                        Brightness and contrast
                      </summary>
                      <div className="grid grid-cols-2 gap-4">
                        <label className="block min-w-0 text-xs">
                          <span className="text-muted-foreground block mb-1 font-semibold uppercase text-xs">
                            Brightness: {liveBrightness}%
                          </span>
                          <input
                            type="range"
                            min={80}
                            max={120}
                            value={liveBrightness}
                            onChange={(e) => pushLight(Number(e.target.value), liveContrast)}
                            className="w-full accent-brand cursor-pointer"
                          />
                        </label>
                        <label className="block min-w-0 text-xs">
                          <span className="text-muted-foreground block mb-1 font-semibold uppercase text-xs">
                            Contrast: {liveContrast}%
                          </span>
                          <input
                            type="range"
                            min={80}
                            max={120}
                            value={liveContrast}
                            onChange={(e) => pushLight(liveBrightness, Number(e.target.value))}
                            className="w-full accent-brand cursor-pointer"
                          />
                        </label>
                      </div>
                      <p className="pb-3.5 pt-3 text-xs leading-snug text-muted-foreground">
                        Use only a little, to fix the light.
                        {!spec.informal &&
                          " Passport and visa authorities can reject photos that look digitally altered — don't change your natural appearance."}
                      </p>
                    </details>
                  </>
                )}
              </div>

              <div className="min-w-0">
                <ExportPanel
                  // On its side nothing measures right: turning it is all there is to say.
                  check={turns === 0 && <CompliancePanel spec={spec} result={print!.result} backgroundKept={segmentationFailed} />}
                  warnings={
                    <>
                      {turns === 0 && <PhotoWarnings result={print!.result} />}
                      {(turns !== 0 || turned) && <SidewaysNote again={turns === 0} onTurn={turnIt} />}
                    </>
                  }
                  // Beside Download: the page opens there, and this photo may be refused.
                  notice={segmentationFailed && (
                    <div role="alert" className="w-full space-y-2 border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm leading-relaxed text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                      <p>
                        <strong>The background is still the old one</strong>, and we couldn&apos;t measure the top of
                        the head. Check that there is space above the hair. Background needed:{" "}
                        {neededBackground(spec)}. Check your internet, close other tabs and tap Try again. If it
                        still doesn&apos;t work, use a laptop or computer.
                      </p>
                      {sourceFile && (
                        <Button variant="outline" onClick={() => pick(sourceFile, turned)}>
                          <RotateCcw className="h-4 w-4" /> Try again
                        </Button>
                      )}
                    </div>
                  )}
                  mainDownload={downloadRow}
                  spec={spec}
                  print={print!}
                  digital={digital!}
                  cropping={editing}
                  // A slider that was just moved hasn't reached the photo yet.
                  updating={rebuilding || liveBrightness !== brightness || liveContrast !== contrast}
                />
              </div>
            </div>
          </div>
        )}

        {(sourceUrl || composite) && null}
      </div>
    </div>
  );
}
