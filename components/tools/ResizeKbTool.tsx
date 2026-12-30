"use client";

import * as React from "react";
import { useUrlKbTarget } from "@/components/tool/useUrlKbTarget";
import { WORKFLOW_GENERIC_IMAGE_KINDS } from "@/lib/workflowHandoff";
import { Loader2 } from "lucide-react";
import type { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";
import { ImageToolShell, type ToolSource } from "./ImageToolShell";
import { LazyBulkTool, useIdleBulkPreload } from "./bulkToolLoader";
import { LazyResizeKbBody, useIdleResizeKbBodyPreload } from "./LazyResizeKbBody";
import { minCapKbForFloor } from "@/lib/utils";
import { track } from "@/lib/analytics";
import type { ExamPhotoWorkflowFlags } from "@/lib/examWorkflow";
import type { FaceCoverageRule } from "@/lib/faceCoverage";

/**
 * The size last made on the resizer page, kept while the site stays open: a second photo is
 * for the same form, and the box was back at 200 (30 Dec 2026).
 */
type UsedSize = NonNullable<React.ComponentProps<typeof LazyResizeKbBody>["lastUsed"]>;
let usedEarlier: UsedSize | undefined;

/** Upper bound for a `?target=` preset — anything larger is not a real form limit. */
const MAX_URL_TARGET_KB = 10_000;

export function ResizeKbTool({
  defaultKb = 200,
  toolName = "resize-kb",
  requiredWidth,
  requiredHeight,
  requiredAspectRatio,
  sidePx,
  faceCoverage,
  downloadName,
  minKb,
  densityDpi,
  requirementLabel,
  examWorkflow,
  hideNextSteps,
  onSignature,
  onSourceChange,
  targetFromUrl = false,
  allowCamera = false,
  minField = false,
  quickSizes = false,
  simple = false,
  sizeOptions = false,
  photoEdit = false,
  cropToFit = false,
  frameHead = false,
  backgroundNote = "Many forms ask for plain white.",
  autoMake = false,
  actionLabel = "Compress to size",
  afterDownload,
  photoLook,
  kept,
  nextSteps,
  bulk = false,
  uploaderVariant,
  uploaderArt,
}: {
  defaultKb?: number;
  /** Take many images at once and open the bulk view (the standalone /tools/resize-kb/ page). */
  bulk?: boolean;
  /** Honour a `?target=<kb>` URL preset (the standalone /tools/resize-kb/ page). */
  targetFromUrl?: boolean;
  /** See ResizeKbBodyProps.minField. */
  minField?: boolean;
  /** See ResizeKbBodyProps.quickSizes. */
  quickSizes?: boolean;
  /** See ResizeKbBodyProps.simple. */
  simple?: boolean;
  /** See ResizeKbBodyProps.sizeOptions. */
  sizeOptions?: boolean;
  /** Offer "Take a photo" next to upload (exam and ID photo resizers). */
  allowCamera?: boolean;
  toolName?: string;
  requiredWidth?: number;
  requiredHeight?: number;
  requiredAspectRatio?: number;
  /** Published pixel range per side (OCI: 200–900) when there's no exact size. */
  sidePx?: { min: number; max: number };
  /** See ResizeKbBodyProps.faceCoverage. */
  faceCoverage?: FaceCoverageRule;
  /** See ResizeKbBodyProps.downloadName. */
  downloadName?: string;
  /** Portal minimum file size (KB band floor) — output is padded up to it. */
  minKb?: number;
  /** See ResizeKbBodyProps.photoEdit. */
  photoEdit?: boolean;
  /** See ResizeKbBodyProps.cropToFit. */
  cropToFit?: boolean;
  /**
   * With photoEdit: start from a head-and-shoulders crop when a face is found,
   * and say on the result when it wasn't, or when the background is unchanged.
   */
  frameHead?: boolean;
  /** See ResizeKbBodyProps.backgroundNote. */
  backgroundNote?: string;
  /** See ResizeKbBodyProps.autoMake. */
  autoMake?: boolean;
  /** The main button's words. */
  actionLabel?: string;
  /** See ResizeKbBodyProps.afterDownload. */
  afterDownload?: React.ComponentProps<typeof LazyResizeKbBody>["afterDownload"];
  /** See ResizeKbBodyProps.photoLook. */
  photoLook?: React.ComponentProps<typeof LazyResizeKbBody>["photoLook"];
  /** See ResizeKbBodyProps.kept. */
  kept?: React.ComponentProps<typeof LazyResizeKbBody>["kept"];
  /** Suggested next tools, instead of the standard ones. */
  nextSteps?: React.ComponentProps<typeof WorkflowNextSteps>["steps"];
  /** Portal-mandated scan DPI, written into the JPEG's JFIF header. */
  densityDpi?: number;
  /** Named requirement for the compliance receipt, e.g. "SSC (Staff Selection Commission)". */
  requirementLabel?: string;
  /** Registry-derived workflow routing for an embedded portal tool. */
  examWorkflow?: ExamPhotoWorkflowFlags;
  /** See ResizeKbBodyProps.hideNextSteps. */
  hideNextSteps?: boolean;
  /** See ResizeKbBodyProps.onSignature. */
  onSignature?: (photo: Blob) => void;
  /** See ResizeKbBodyProps.onSourceChange. */
  onSourceChange?: (source: ToolSource | null) => void;
  /** Style only. See ImageToolShell. */
  uploaderVariant?: "solo";
  /** Style only. See ImageToolShell. */
  uploaderArt?: React.ReactNode;
}) {
  React.useEffect(() => {
    track({ name: "tool_view", tool: toolName });
  }, [toolName]);
  useIdleResizeKbBodyPreload();
  // The bulk view's code is fetched on idle so it's ready when a multi-pick lands.
  useIdleBulkPreload(bulk);
  // Body mounts only after a file is loaded, by which point this has resolved,
  // so the URL preset seeds its target field.
  const urlKb = useUrlKbTarget(targetFromUrl, minKb ? minCapKbForFloor(minKb) : 5, MAX_URL_TARGET_KB);

  const [used, setUsed] = React.useState<UsedSize>();
  const lastUsed = simple ? used ?? (urlKb ? { kb: urlKb, min: "" } : usedEarlier) : undefined;
  const onUsed = React.useCallback((size: UsedSize) => {
    usedEarlier = size;
    setUsed(size);
  }, []);

  return (
    <ImageToolShell
      acceptedWorkflowKinds={WORKFLOW_GENERIC_IMAGE_KINDS}
      allowCamera={allowCamera}
      uploaderVariant={uploaderVariant}
      uploaderArt={uploaderArt}
      ownSize={simple}
      uploaderButton={bulk ? "Choose photos" : undefined}
      uploaderTitle={bulk ? "Pick one photo or many, or drop them here" : undefined}
      uploaderHint="Start from the original photo, not a copy that was already compressed"
      bulk={
        bulk
          ? (files, exit, pickedAt) => (
              <React.Suspense
                fallback={
                  // About as tall as the view it waits for, so the page moves once, on the pick.
                  <p className="flex min-h-[34rem] items-start gap-2 text-sm text-muted-foreground sm:min-h-[30rem]">
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> Opening {files.length} images…
                  </p>
                }
              >
                <LazyBulkTool files={files} onExit={exit} pickedAt={pickedAt} simple />
              </React.Suspense>
            )
          : undefined
      }
    >
      {(source) => (
        <LazyResizeKbBody
          source={source}
          defaultKb={urlKb ?? defaultKb}
          toolName={toolName}
          requiredWidth={requiredWidth}
          requiredHeight={requiredHeight}
          requiredAspectRatio={requiredAspectRatio}
          sidePx={sidePx}
          faceCoverage={faceCoverage}
          downloadName={downloadName}
          minKb={minKb}
          minField={minField}
          quickSizes={quickSizes}
          simple={simple}
          lastUsed={lastUsed}
          onUsed={simple ? onUsed : undefined}
          sizeOptions={sizeOptions}
          photoEdit={photoEdit}
          cropToFit={cropToFit}
          frameHead={frameHead}
          backgroundNote={backgroundNote}
          autoMake={autoMake}
          actionLabel={actionLabel}
          afterDownload={afterDownload}
          photoLook={photoLook}
          kept={kept}
          nextSteps={nextSteps}
          densityDpi={densityDpi}
          requirementLabel={requirementLabel}
          examWorkflow={examWorkflow}
          hideNextSteps={hideNextSteps}
          onSignature={onSignature}
          onSourceChange={onSourceChange}
        />
      )}
    </ImageToolShell>
  );
}
