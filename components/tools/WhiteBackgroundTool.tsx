"use client";

import * as React from "react";
import { WORKFLOW_GENERIC_IMAGE_KINDS } from "@/lib/workflowHandoff";
import { Download, Minimize2, Crop, FileText } from "lucide-react";
import { useShowOnce } from "@/components/tool/useShowOnce";
import { CutoutProgress } from "@/components/tool/CutoutProgress";
import { Button } from "@/components/ui/button";
import { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";
import { ImageToolShell, PreviewFrame, type ToolSource } from "./ImageToolShell";
import { isLostDownload } from "@/lib/cutoutDownload";
import { compositeFull, cutoutFailedWords, isAlreadyCutOut, removeBgSmart } from "@/lib/segmentation";
import { canvasToBlob, imageToCanvas } from "@/lib/imaging";
import { downloadBlob } from "@/lib/download";
import { track, deviceClass } from "@/lib/analytics";

const TOOL = "white-background";

const PRESETS = ["#FFFFFF", "#F5F5F5", "#DCDCDC", "#EFEAD9", "#A4C8E1"];

function Body({ source }: { source: ToolSource }) {
  const downloadRow = React.useRef<HTMLDivElement>(null);
  const showDownload = useShowOnce(downloadRow, source.pickedAt);
  const [busy, setBusy] = React.useState(false);
  const [hex, setHex] = React.useState("#FFFFFF");
  const [url, setUrl] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  /** Said above a result that stays: another colour could not be made. */
  const [colourProblem, setColourProblem] = React.useState<string | null>(null);
  const [retryCount, setRetryCount] = React.useState(0);
  /** Counts the cut-outs made, so that each new one is drawn. */
  const [cutouts, setCutouts] = React.useState(0);
  const cutoutRef = React.useRef<HTMLCanvasElement | null>(null);
  const outRef = React.useRef<HTMLCanvasElement | null>(null);
  const prevUrlRef = React.useRef<string | null>(null);
  /** Set for a photo that was on white already: what white is drawn from, without a cut-out. */
  const onWhiteRef = React.useRef<HTMLCanvasElement | null>(null);
  const toWhite = hex.toUpperCase() === "#FFFFFF";

  // Cut out once on load; re-compositing on colour change is cheap.
  React.useEffect(() => {
    if (cutoutRef.current || (toWhite && onWhiteRef.current)) return;
    let cancelled = false;
    track({ name: "tool_start", tool: TOOL, device: deviceClass() });
    (async () => {
      setBusy(true);
      setError(null);
      cutoutRef.current = null;
      try {
        // On white already: a cut-out only puts holes in the hair.
        if (toWhite) {
          const { cutPlainBackground } = await import("@/lib/plainBackground");
          if (cancelled) return;
          onWhiteRef.current = cutPlainBackground(source.image, source.size, hex);
        }
        if (!toWhite || !onWhiteRef.current) {
          // From Remove Background the picture is cut out already. Cutting it
          // again took as long as the first time and brought old background back.
          // A see-through file of the visitor's own may still have its room in it.
          const cutout = source.handedOver && isAlreadyCutOut(source.image, source.size)
            ? imageToCanvas(source.image, source.size.width, source.size.height)
            : await removeBgSmart(source.image, source.file, source.size);
          if (cancelled) return;
          cutoutRef.current = cutout;
        }
        setColourProblem(null);
        setCutouts((n) => n + 1);
      } catch (e) {
        console.error("[white-background]", e);
        if (!cancelled) {
          if (onWhiteRef.current) {
            // The photo on white is still good: keep it and its Download.
            setHex("#FFFFFF");
            // There is no Try again here: the colours themselves are the way on.
            setColourProblem(
              `The colour was not changed: your photo is still on white. ${isLostDownload(e) ? "Connect to the internet" : "Close other tabs"} and choose the colour again.`,
            );
          } else setError(cutoutFailedWords(e));
          track({ name: "tool_failure", tool: TOOL, device: deviceClass(), reason: "remove-bg" });
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hex matters only as white or not
  }, [source, retryCount, toWhite]);

  // Re-composite whenever the cutout is ready or the colour changes.
  React.useEffect(() => {
    const from = (toWhite && onWhiteRef.current) || cutoutRef.current;
    if (!from) return;
    let cancelled = false;
    (async () => {
      const out = compositeFull(from, hex);
      outRef.current = out;
      const blob = await canvasToBlob(out, "image/png");
      if (cancelled) return;
      const newUrl = URL.createObjectURL(blob);
      if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current);
      prevUrlRef.current = newUrl;
      setUrl(newUrl);
      track({ name: "tool_success", tool: TOOL, device: deviceClass() });
    })().catch((e) => {
      // Too little memory for the finished picture: say so instead of showing nothing.
      console.error("[white-background]", e);
      if (cancelled) return;
      cutoutRef.current = onWhiteRef.current = null; // "Try again" starts from the photo
      setError(cutoutFailedWords(e));
      track({ name: "tool_failure", tool: TOOL, device: deviceClass(), reason: "draw" });
    });
    return () => {
      cancelled = true;
    };
  }, [hex, toWhite, cutouts]);

  const onDownload = async (type: "image/png" | "image/jpeg") => {
    if (!outRef.current) return;
    const blob = await canvasToBlob(outRef.current, type, 0.95);
    downloadBlob(blob, `solid-background.${type === "image/png" ? "png" : "jpg"}`, TOOL);
  };

  // Also while the finished picture is being drawn: showing nothing for that moment
  // closed the page up and opened it again (layout shift 0.53, 29 Dec 2026). The
  // result's height is held from the start for the same reason.
  if (busy || (!url && !error))
    return (
      <div className="min-h-[40rem] sm:min-h-[30rem]">
        {url && onWhiteRef.current && (
          // The photo on white is finished: nobody has to wait out a download for it.
          <Button
            variant="outline"
            onClick={() => {
              setHex("#FFFFFF");
              setBusy(false);
            }}
          >
            Keep it white
          </Button>
        )}
        <CutoutProgress label="Removing background…" thumbnailUrl={source.thumbUrl || source.url} />
      </div>
    );
  if (error)
    return (
      <div className="space-y-2">
        <p className="border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive">
          {error}
        </p>
        <Button variant="outline" size="sm" onClick={() => setRetryCount((c) => c + 1)}>
          Try again
        </Button>
      </div>
    );

  return (
    <div className="space-y-4">
      {colourProblem && (
        <p role="alert" className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          {colourProblem}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <figure className="space-y-1.5">
          <PreviewFrame>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={source.url} alt="Original" className="max-h-[260px] w-auto rounded-md" />
          </PreviewFrame>
          <figcaption className="text-center font-mono text-xs text-ink-soft">Before</figcaption>
        </figure>
        <figure className="space-y-1.5">
          <PreviewFrame>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url ?? source.url} alt="New background" className="max-h-[260px] w-auto rounded-md" onLoad={showDownload} />
          </PreviewFrame>
          <figcaption className="text-center font-mono text-xs text-ink-soft">After</figcaption>
        </figure>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="eyebrow">Background</span>
        {PRESETS.map((p) => (
          <button
            key={p}
            onClick={() => setHex(p)}
            aria-label={p}
            className={`h-7 w-7 rounded-md border ${hex.toUpperCase() === p ? "border-brand" : "border-hairline-strong"}`}
            style={{ backgroundColor: p }}
          />
        ))}
        <input
          type="color"
          value={hex}
          onChange={(e) => setHex(e.target.value)}
          className="h-7 w-9 cursor-pointer rounded-md border border-hairline-strong bg-transparent"
          aria-label="Custom colour"
        />
        <code className="font-mono text-[14px] text-ink-soft">{hex.toUpperCase()}</code>
      </div>

      <div ref={downloadRow} className="flex scroll-mb-40 flex-wrap gap-2">
        <Button variant="cta" onClick={() => onDownload("image/jpeg")}>
          <Download className="h-4 w-4" strokeWidth={1.75} /> Download JPG
        </Button>
        <Button variant="outline" onClick={() => onDownload("image/png")}>
          <Download className="h-4 w-4" strokeWidth={1.75} /> Download PNG
        </Button>
      </div>

      <WorkflowNextSteps
        getBlob={async () => {
          if (!outRef.current) throw new Error("No output canvas");
          return canvasToBlob(outRef.current, "image/jpeg", 0.92);
        }}
        filename="photo-white-bg.jpg"
        assetKind="photo"
        steps={[
          {
            slug: "resize-kb",
            label: "Compress to KB",
            hint: "Hit exact file size limits for exam and visa portals",
            icon: <Minimize2 className="h-4 w-4" strokeWidth={1.75} />,
          },
          {
            slug: "image-crop",
            label: "Crop to Size",
            hint: "Trim to passport, square, or custom dimensions",
            icon: <Crop className="h-4 w-4" strokeWidth={1.75} />,
          },
          {
            slug: "photo-with-name-date",
            label: "Add Name & Date",
            hint: "Add exam strip with your name, roll number, and date",
            icon: <FileText className="h-4 w-4" strokeWidth={1.75} />,
          },
        ]}
      />
    </div>
  );
}

export function WhiteBackgroundTool() {
  React.useEffect(() => {
    track({ name: "tool_view", tool: TOOL });
  }, []);
  return (
    <ImageToolShell
      acceptedWorkflowKinds={WORKFLOW_GENERIC_IMAGE_KINDS}
      uploaderHint="A head-and-shoulders photo in even light gives the cleanest edge around the hair"
    >
      {(source) => <Body source={source} />}
    </ImageToolShell>
  );
}
