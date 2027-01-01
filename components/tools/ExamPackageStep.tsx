"use client";

import * as React from "react";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Crop, FileUp, Loader2, RotateCw } from "lucide-react";
import { useShowOnce } from "@/components/tool/useShowOnce";
import { Button } from "@/components/ui/button";
import type { KitAsset, KitKind } from "@/lib/examPackage";
import type { CropRect } from "@/lib/faceCoverage";
import { nextPaint } from "@/lib/nextPaint";
import { formatKb, kbCapBytes, kbFloorBytes } from "@/lib/utils";
import { CROP_BOX_FAILED } from "@/lib/toolWords";
import { LazyCropPanel, preloadCropPanel } from "./LazyCropPanel";
import type { KitFileState } from "./useKitFile";

const NOTICE =
  "border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300";

/** Something to know about the file before it is used, with the way to put it right. */
export function KitNotice({
  children,
  action,
  onAction,
}: {
  children: React.ReactNode;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className={`${NOTICE} space-y-2`}>
      <p role="status">{children}</p>
      {action && (
        <Button type="button" variant="outline" size="sm" onClick={onAction}>
          {action}
        </Button>
      )}
    </div>
  );
}

export function KitBack({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 text-xs font-medium text-ink-soft transition-colors hover:text-brand"
    >
      <ChevronLeft className="h-3.5 w-3.5" /> Back
    </button>
  );
}

/** Takes the photo or signature, and shows the finished file with the ways to change it. */
export function KitUploadStep({
  kind,
  label,
  hint,
  file,
  notes,
  noting,
  mayPass,
  cropShape,
  onFile,
  onNext,
  onBack,
  nextLabel,
  targetKb,
  minKb,
}: {
  kind: KitKind;
  label: string;
  hint: string;
  file: KitFileState;
  /** What to know about the finished file, above the buttons. */
  notes?: React.ReactNode;
  /** The notes are still being worked out, and may get longer. */
  noting?: boolean;
  /** Files that came along are still being made, and may lead to another step. */
  mayPass?: boolean;
  /** The photo's shape, width ÷ height; any shape without it. */
  cropShape?: number;
  onFile: (f: File) => void;
  onNext: () => void;
  onBack: () => void;
  nextLabel: string;
  targetKb: number;
  minKb?: number;
}) {
  const { asset, error, turn, recrop } = file;
  const [openingCrop, setOpeningCrop] = React.useState(false);
  const busy = file.busy ?? (openingCrop ? "Opening the crop box…" : null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [cropping, setCropping] = React.useState<{ url: string; size: { width: number; height: number } } | null>(null);
  const [cropFailed, setCropFailed] = React.useState(false);
  const cropBox = React.useRef<HTMLDivElement>(null);
  const cropButton = React.useRef<HTMLButtonElement>(null);
  const card = React.useRef<HTMLDivElement>(null);

  // The finished file and the button that goes on come onto the screen together: on a small
  // phone the button was behind the ad at the bottom (31 Dec 2026). Again when the notes above
  // it are complete. A frame later, because a new step is first shown from its top.
  const [pickedAt, setPickedAt] = React.useState(() => performance.now());
  const goOnRow = React.useRef<HTMLDivElement>(null);
  const showMade = useShowOnce(goOnRow, pickedAt, card);
  const showNoted = useShowOnce(goOnRow, pickedAt, card);
  const ready = !!asset && !busy && !mayPass;
  React.useEffect(() => {
    if (!ready) return;
    const frame = requestAnimationFrame(() => {
      showMade();
      if (!noting) showNoted();
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, noting, showMade, showNoted]);

  // So the crop box opens on the tap.
  const hasPhoto = kind === "photo" && !!asset;
  React.useEffect(() => {
    if (hasPhoto) preloadCropPanel();
  }, [hasPhoto]);
  const cropUrl = cropping?.url;
  React.useEffect(() => {
    if (!cropUrl) return;
    cropBox.current?.scrollIntoView({ block: "start" });
    return () => URL.revokeObjectURL(cropUrl);
  }, [cropUrl]);

  const openCrop = async () => {
    if (!asset) return;
    setCropFailed(false);
    setOpeningCrop(true);
    try {
      const [{ cropView }] = await Promise.all([import("@/lib/examPackageMake"), nextPaint()]);
      setCropping(await cropView(asset.from));
    } catch (err) {
      console.error("[exam-kit] could not open the crop box", err);
      setCropFailed(true);
    } finally {
      setOpeningCrop(false);
    }
  };
  const closeCrop = () => {
    setCropping(null);
    requestAnimationFrame(() => {
      cropButton.current?.focus({ preventScroll: true });
      cropButton.current?.scrollIntoView({ block: "center" });
    });
  };

  // "Crop closer" and the like go away while the file is made again. Keyboard and screen
  // reader users go on from the picture they changed, not from the top of the page.
  // The same when the first file is ready and takes the place of the upload box.
  const remaking = !!asset && !!busy && !cropping;
  const hasFile = !!asset;
  const hadFile = React.useRef(hasFile);
  React.useEffect(() => {
    const added = hasFile && !hadFile.current;
    hadFile.current = hasFile;
    if ((remaking || added) && document.activeElement === document.body) card.current?.focus({ preventScroll: true });
  }, [remaking, hasFile]);

  const pick = (picked: File) => {
    setPickedAt(performance.now());
    onFile(picked);
  };

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept="image/*,.heic,.heif"
      className="hidden"
      onChange={(e) => {
        const picked = e.target.files?.[0];
        if (picked) pick(picked);
        // So the same file can be chosen again.
        e.target.value = "";
      }}
    />
  );

  if (cropping && asset) {
    return (
      <div ref={cropBox} className="scroll-mt-20">
        <LazyCropPanel
          src={cropping.url}
          photoSize={cropping.size}
          aspect={cropShape}
          crop={asset.cut}
          onCancel={closeCrop}
          onApply={(rect: CropRect) => {
            closeCrop();
            recrop(rect);
          }}
          onFailed={() => {
            setCropping(null);
            setCropFailed(true);
          }}
        />
      </div>
    );
  }

  const overCap = asset && asset.bytes > kbCapBytes(targetKb);
  const belowMin = asset && minKb && asset.bytes < kbFloorBytes(minKb);

  return (
    <div className="space-y-4">
      {input}
      <KitBack onClick={onBack} />

      {error && (
        <div role="alert" className="space-y-2 border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive">
          <p>{error.text}</p>
          {error.retry && (
            <Button type="button" variant="outline" size="sm" onClick={error.retry}>
              Try again
            </Button>
          )}
        </div>
      )}

      {!asset && (
        <div
          role="button"
          tabIndex={0}
          aria-disabled={!!busy}
          onClick={() => {
            if (!busy) inputRef.current?.click();
          }}
          onKeyDown={(e) => {
            if (busy || (e.key !== "Enter" && e.key !== " ")) return;
            e.preventDefault();
            inputRef.current?.click();
          }}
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
            if (!busy && e.dataTransfer.files?.[0]) pick(e.dataTransfer.files[0]);
          }}
          className={`flex flex-col items-center gap-2 rounded-lg border border-dashed border-hairline-strong bg-paper p-8 text-center transition-colors ${
            busy ? "cursor-wait" : "cursor-pointer hover:bg-accent/40"
          }`}
        >
          {busy ? (
            <Loader2 className="h-8 w-8 animate-spin text-brand" />
          ) : (
            <FileUp className="h-8 w-8 text-brand" strokeWidth={1.75} />
          )}
          <p role={busy ? "status" : undefined} className="text-sm font-semibold tracking-tight">
            {busy ?? label}
          </p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      )}

      {asset && (
        <>
          <KitAssetCard ref={card} asset={asset} busy={busy} large>
            <Button type="button" variant="outline" size="sm" onClick={turn}>
              <RotateCw className="h-4 w-4" strokeWidth={1.75} /> Turn
            </Button>
            {kind === "photo" && (
              <Button ref={cropButton} type="button" variant="outline" size="sm" disabled={!!busy} onClick={openCrop}>
                <Crop className="h-4 w-4" strokeWidth={1.75} /> Adjust crop
              </Button>
            )}
          </KitAssetCard>
          {cropFailed && (
            <p role="alert" className="text-sm text-destructive">
              {CROP_BOX_FAILED}
            </p>
          )}
          {overCap && (
            <p className={NOTICE}>
              Still over the {targetKb} KB limit even after automatic resizing. Replace it with a tighter,
              higher-contrast{" "}
              {kind === "signature" ? "signature scan (dark ink on plain white paper)" : "photo"} to continue.
            </p>
          )}
          {!overCap && belowMin && (
            <p className={NOTICE}>
              File is below the {minKb} KB minimum required by this portal. Replace it with a higher-quality{" "}
              {kind === "signature" ? "signature scan" : "photo"} to continue.
            </p>
          )}
          {!busy && notes}
          <div ref={goOnRow} className="flex scroll-mb-40 scroll-mt-20 flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={!!busy} onClick={() => inputRef.current?.click()}>
              Replace
            </Button>
            <Button variant="cta" size="sm" onClick={onNext} disabled={!asset.compliant || !!busy}>
              {nextLabel} <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export function KitAssetCard({
  asset,
  busy,
  large,
  children,
  ref,
}: {
  asset: KitAsset;
  /** Being made again: what is happening. */
  busy?: string | null;
  /** Large enough to see whether the head is whole; lower on a short phone, for the buttons. */
  large?: boolean;
  children?: React.ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ref}
      tabIndex={ref ? -1 : undefined}
      className="space-y-2 rounded-md border border-hairline bg-paper p-3 focus:outline-none"
    >
      <div className={`flex items-center justify-center overflow-hidden rounded bg-accent/5 p-3 ${large ? "h-44 max-sm:[@media(max-height:700px)]:h-32" : "h-28"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={asset.url}
          alt={asset.kind}
          className={`max-h-full max-w-full object-contain ${busy ? "opacity-40" : ""}`}
        />
      </div>
      {/* One on top of the other: on a phone the facts are two lines and the progress one, and
          a second tap on Turn missed the button. */}
      <div className="grid text-xs text-ink-soft [&>*]:[grid-area:1/1]">
        {busy && (
          <p role="status" className="flex items-center gap-1.5 self-start">
            <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2.25} /> {busy}
          </p>
        )}
        <p className={`font-mono ${busy ? "invisible" : ""}`}>
          {asset.kind} · {formatKb(asset.bytes)} · {asset.width}×{asset.height}px{" "}
          {asset.compliant ? (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <Check className="h-3 w-3" strokeWidth={2.25} /> size OK
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-amber-600">
              <AlertTriangle className="h-3 w-3" strokeWidth={2.25} /> check size
            </span>
          )}
        </p>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}
