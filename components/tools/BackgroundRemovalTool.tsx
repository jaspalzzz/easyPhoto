"use client";

import * as React from "react";
import { WORKFLOW_GENERIC_IMAGE_KINDS } from "@/lib/workflowHandoff";
import { Download, Palette, Crop, Minimize2, Loader2 } from "lucide-react";
import { useShowOnce } from "@/components/tool/useShowOnce";
import { CutoutProgress } from "@/components/tool/CutoutProgress";
import { Button } from "@/components/ui/button";
import { CropMarks } from "@/components/site/CropMarks";
import { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";
import { ImageToolShell, PreviewFrame, type ToolSource } from "./ImageToolShell";
import { LazyBulkTool, useIdleBulkPreload } from "./bulkToolLoader";
import { cutoutFailedWords, removeBgSmart } from "@/lib/segmentation";
import { canvasToBlob } from "@/lib/imaging";
import { downloadBlob } from "@/lib/download";
import { track, deviceClass } from "@/lib/analytics";

const TOOL = "background-removal";
const BULK_TOOL = "background-removal-bulk";

/** The tallest the finished picture is shown, in px. */
const SHOWN_H = 360;

function Body({ source }: { source: ToolSource }) {
  const downloadRow = React.useRef<HTMLDivElement>(null);
  const showDownload = useShowOnce(downloadRow, source.pickedAt);
  const [busy, setBusy] = React.useState(false);
  const [url, setUrl] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [retryCount, setRetryCount] = React.useState(0);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  // Revoke the object URL when it is replaced or the component unmounts,
  // mirroring the cleanup pattern in ResizeKbTool.
  React.useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  // Auto-run on load — background removal is the whole point of this tool.
  React.useEffect(() => {
    let cancelled = false;
    track({ name: "tool_start", tool: TOOL, device: deviceClass() });
    (async () => {
      setBusy(true);
      setError(null);
      try {
        const cutout = await removeBgSmart(source.image, source.file, source.size);
        if (cancelled) return;
        canvasRef.current = cutout;
        const blob = await canvasToBlob(cutout, "image/png");
        if (cancelled) return;
        setUrl(URL.createObjectURL(blob));
        track({ name: "tool_success", tool: TOOL, device: deviceClass() });
      } catch (e) {
        console.error("[background-removal]", e);
        if (!cancelled) {
          setError(cutoutFailedWords(e));
          track({ name: "tool_failure", tool: TOOL, device: deviceClass(), reason: "remove-bg" });
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [source, retryCount]);

  const onDownload = async () => {
    if (!canvasRef.current) return;
    const blob = await canvasToBlob(canvasRef.current, "image/png");
    downloadBlob(blob, "background-removed.png", TOOL);
  };

  // From the first paint, and as tall as the wait for the photo to open: a moment with
  // nothing here closed the page up and opened it again.
  if (busy || (!url && !error))
    return (
      <div className="max-md:min-h-[33rem]">
        <CutoutProgress label="Removing background…" thumbnailUrl={source.thumbUrl || source.url} />
      </div>
    );

  if (error)
    return (
      <div className="space-y-2">
        <p className="border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive">
          {error}
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setError(null);
            setBusy(false);
            setRetryCount((c) => c + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  if (!url) return null;

  const { width, height } = source.size;
  return (
    <div className="space-y-4">
      <div className="relative">
        <PreviewFrame checker>
          {/* Its place is held until it is drawn: Download slid from under the finger. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="Background removed" className="h-auto" style={{ width: Math.min(width, (SHOWN_H * width) / height), aspectRatio: width / height }} onLoad={showDownload} />
        </PreviewFrame>
        <CropMarks size={16} inset={8} />
      </div>
      <div ref={downloadRow} className="scroll-mb-40">
        <Button variant="cta" onClick={onDownload}>
          <Download className="h-4 w-4" strokeWidth={1.75} /> Download transparent PNG
        </Button>
      </div>

      <WorkflowNextSteps
        getBlob={async () => {
          if (!canvasRef.current) throw new Error("No output canvas");
          return canvasToBlob(canvasRef.current, "image/png");
        }}
        filename="photo-no-bg.png"
        assetKind="photo"
        steps={[
          {
            slug: "white-background",
            label: "Add White Background",
            hint: "Replace transparency with white or any solid color",
            icon: <Palette className="h-4 w-4" strokeWidth={1.75} />,
          },
          {
            slug: "image-crop",
            label: "Crop to Size",
            hint: "Trim to passport, square, or custom dimensions",
            icon: <Crop className="h-4 w-4" strokeWidth={1.75} />,
          },
          {
            slug: "resize-kb",
            label: "Resize for Portal",
            hint: "Hit exact KB limits for exam and visa portals",
            icon: <Minimize2 className="h-4 w-4" strokeWidth={1.75} />,
          },
        ]}
      />
    </div>
  );
}

export function BackgroundRemovalTool() {
  React.useEffect(() => {
    track({ name: "tool_view", tool: TOOL });
  }, []);
  // Ready when a multi-pick lands (see bulkToolLoader).
  useIdleBulkPreload();
  return (
    <ImageToolShell
      acceptedWorkflowKinds={WORKFLOW_GENERIC_IMAGE_KINDS}
      uploaderHint="Works best when the person or object stands out clearly from what is behind it"
      bulk={(files, exit) => (
        <React.Suspense
          fallback={
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> Opening {files.length} images…
            </p>
          }
        >
          <LazyBulkTool
            files={files}
            onExit={exit}
            tool={BULK_TOOL}
            removeBackground
            initialSettings={{ format: "png" }}
          />
        </React.Suspense>
      )}
    >
      {(source) => <Body source={source} />}
    </ImageToolShell>
  );
}
