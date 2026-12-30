"use client";

import * as React from "react";
import { RotateCcw, AlertCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { revealNote, Uploader } from "@/components/tool/Uploader";
import { useTouchWatch } from "@/components/tool/useShowOnce";
import { ProcessingState } from "@/components/site/ProcessingState";
import { CropMarks } from "@/components/site/CropMarks";
import { loadImageFromFile, type LoadedImage } from "@/lib/pipeline";
import { ensureDecodable } from "@/lib/heic";
import {
  consumeWorkflowPayload,
  loadLastPhoto,
  photoLeftHere,
  photoOnPage,
  type WorkflowImageAssetKind,
} from "@/lib/workflowHandoff";
import { cn } from "@/lib/utils";

export interface ToolSource extends LoadedImage {
  file: File;
  /** Bytes of the file as it was chosen, when `file` is a JPG made from it (iPhone HEIC). */
  pickedBytes?: number;
  /**
   * A small (~480px) JPEG data URL of the image, for the in-progress preview.
   * Showing the full-resolution `url` in an <img> during a heavy AI run forces
   * the browser to keep a second full-res decoded bitmap in memory — enough to
   * make iOS Safari stop painting the rest of the page (or reload the tab) on a
   * 12MP phone photo. This downscaled copy is a few KB and avoids that spike.
   */
  thumbUrl: string;
  /** When it was chosen (performance.now()), before it was opened. See touchedSince. */
  pickedAt: number;
  /** Came straight from another tool of ours, not from the visitor's files. */
  handedOver?: boolean;
}

/** Downscaled JPEG data URL of a loaded image — cheap preview, tiny memory. */
function makeThumbDataUrl(
  image: HTMLImageElement,
  size: { width: number; height: number },
  maxEdge = 480
): string {
  try {
    const scale = Math.min(1, maxEdge / Math.max(size.width, size.height));
    const w = Math.max(1, Math.round(size.width * scale));
    const h = Math.max(1, Math.round(size.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(image, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.82);
  } catch {
    return ""; // fall back to no thumbnail rather than break the tool
  }
}

const LastPhoto = React.lazy(loadLastPhoto);

/**
 * Shared chrome for the single-image tools: in-memory upload (never sent to a
 * server), load + error states, reset, and a render-prop body that receives the
 * loaded image. Keeps every tool consistent and DRY.
 */
export function ImageToolShell({
  children,
  acceptedWorkflowKinds,
  uploaderTitle,
  uploaderHint,
  uploaderButton,
  allowCamera = false,
  bulk,
  uploaderVariant,
  uploaderArt,
  ownSize = false,
}: {
  children: (source: ToolSource, reset: () => void) => React.ReactNode;
  /** Asset kinds this workspace can safely interpret. */
  acceptedWorkflowKinds: readonly WorkflowImageAssetKind[];
  /** Override the dropzone copy (e.g. for signature scans, not photos). */
  uploaderTitle?: string;
  uploaderHint?: string;
  /** See UploaderProps.buttonLabel. */
  uploaderButton?: string;
  /** Offer "Take a photo" next to upload — for photo inputs, not signature scans. */
  allowCamera?: boolean;
  /**
   * Renders the bulk view when two or more images are chosen at once. Without
   * it the tool takes one image, as before. The picker allows many files only
   * after hydration, so the static HTML is unchanged.
   */
  bulk?: (files: File[], exit: () => void, pickedAt: number) => React.ReactNode;
  /**
   * Style only: put the upload box on the redesigned navy card until a photo is
   * loaded. The working tool keeps its own light panel. Needs
   * app/refined/base.css and resizer.css. Left out, nothing changes.
   */
  uploaderVariant?: "solo";
  /** Drawing for that card. Rendered on the server and passed in by the page. */
  uploaderArt?: React.ReactNode;
  /** Name the photo's own pixels, not those of the smaller copy a phone works on. */
  ownSize?: boolean;
}) {
  const [source, setSource] = React.useState<ToolSource | null>(null);
  // The camera option appears after hydration: whether a camera exists is only
  // known in the browser, and keeping it out of the static HTML leaves the
  // page text Google sees unchanged.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [bulkFiles, setBulkFiles] = React.useState<File[] | null>(null);
  const bulkPickedAt = React.useRef(0);
  const openBulk = (files: File[]) => {
    bulkPickedAt.current = performance.now();
    setBulkFiles(files);
  };
  useTouchWatch();
  const manyRef = React.useRef<HTMLInputElement>(null);

  const loadFile = React.useCallback(async (file: File, handedOver = false) => {
    const pickedAt = performance.now();
    setLoading(true);
    setError(null);
    try {
      const decodable = await ensureDecodable(file);
      const loaded = await loadImageFromFile(decodable);
      const thumbUrl = makeThumbDataUrl(loaded.image, loaded.size);
      setSource({ ...loaded, file: decodable, pickedBytes: decodable === file ? undefined : file.size, thumbUrl, pickedAt, handedOver });
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : "Could not read that image file. Try a JPG, PNG or WebP."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-load a blob passed from the previous tool via the workflow handoff.
  // Runs once on mount; consume-once semantics prevent strict-mode double-fire.
  React.useEffect(() => {
    const payload = consumeWorkflowPayload(acceptedWorkflowKinds);
    if (!payload) return;
    const file = new File([payload.blob], payload.filename, { type: payload.blob.type });
    void loadFile(file, true);
  }, [acceptedWorkflowKinds, loadFile]);

  React.useEffect(
    () => (source ? photoOnPage(source.file, acceptedWorkflowKinds, source.handedOver) : undefined),
    [source, acceptedWorkflowKinds],
  );

  const onFile = (file: File) => loadFile(file);

  const reset = () => {
    if (source?.url) URL.revokeObjectURL(source.url);
    setSource(null);
    setError(null);
  };

  const named = source && ((ownSize && source.originalSize) || source.size);

  const errorNote = error && (
    <div ref={revealNote} data-upload-error role="alert" className="flex scroll-mb-28 scroll-mt-20 items-start gap-2 border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
      <span>{error}</span>
    </div>
  );
  const empty = !source && !loading && !bulkFiles;
  const left = empty ? photoLeftHere(acceptedWorkflowKinds) : null;
  const lastPhoto = left && (
    <React.Suspense fallback={null}>
      <LastPhoto file={left} photo={acceptedWorkflowKinds.some((kind) => kind === "photo")} onFile={onFile} />
    </React.Suspense>
  );
  const uploader = empty && (
    <Uploader
      onFile={onFile}
      onFiles={bulk && mounted ? (files) => { setError(null); openBulk(files); } : undefined}
      title={uploaderTitle}
      hint={uploaderHint}
      buttonLabel={uploaderButton}
      allowCamera={allowCamera && mounted}
      variant={uploaderVariant}
      art={uploaderArt}
    />
  );
  const progress = loading && <ProcessingState label="Reading your image…" bare={!!uploaderVariant} />;

  if (uploaderVariant && !source && !bulkFiles) {
    return (
      <div className="rf-tray rf-tray-solo">
        <div className="rf-tray-drop">
          {errorNote && <div className="rf-tray-sheet">{errorNote}</div>}
          {lastPhoto}
          {uploader}
          {progress && <div className="rf-tray-sheet">{progress}</div>}
        </div>
      </div>
    );
  }

  // The empty box is a card already; the frame is for the working tool.
  const working = !!source || !!bulkFiles;
  return (
    <div className={cn(working && "panel", uploaderVariant && "rf-work")}>
      <div className={cn("space-y-6", working && "p-4 sm:p-6")}>
        {errorNote}

        {bulk && bulkFiles && bulk(bulkFiles, () => setBulkFiles(null), bulkPickedAt.current)}

        {empty && <div>{lastPhoto}{uploader}</div>}

        {/* A large photo takes seconds to open on a slow phone. Without this height an ad
            slid up under the message, and away again when the tool came. */}
        {progress && <div className="max-md:min-h-screen">{progress}</div>}

        {source && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <p className="spec min-w-0 max-w-full truncate normal-case tracking-[0.04em]">
                {source.file.name} · {named?.width}×{named?.height}px
              </p>
              <div className="flex flex-wrap gap-2">
                {bulk && (
                  // Shown only once a visitor's own photo is loaded, so it tells
                  // them about bulk without changing the page text Google sees.
                  <Button variant="outline" size="sm" onClick={() => manyRef.current?.click()}>
                    <Plus className="h-4 w-4" strokeWidth={1.75} /> Add more photos
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={reset}>
                  <RotateCcw className="h-4 w-4" strokeWidth={1.75} /> New image
                </Button>
              </div>
            </div>
            {children(source, reset)}
            {bulk && (
              <input
                ref={manyRef}
                type="file"
                multiple
                accept="image/*,.heic,.heif"
                aria-label="Add more photos"
                className="hidden"
                onChange={(e) => {
                  const images = Array.from(e.target.files ?? []).filter(
                    (f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name),
                  );
                  e.target.value = "";
                  if (images.length === 0) return;
                  // Keep the photo already chosen, then the new ones.
                  const all = [source.file, ...images];
                  reset();
                  openBulk(all);
                }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** A checkerboard-backed preview frame (so transparency is visible). */
export function PreviewFrame({
  children,
  checker,
}: {
  children: React.ReactNode;
  checker?: boolean;
}) {
  return (
    <div
      className={`ep-fade-in relative flex justify-center rounded-md border border-hairline p-4 ${checker ? "checkerboard" : "bg-paper"}`}
    >
      <CropMarks size={14} inset={8} className="opacity-60" />
      {children}
    </div>
  );
}
