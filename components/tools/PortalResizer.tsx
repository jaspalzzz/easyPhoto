"use client";

import * as React from "react";
import { PORTAL_PRESETS } from "@/lib/portalPresets";
import { formatIsoDate, photoDimsPx, sigDimsPx, specProvenance } from "@/lib/specRegistry";
import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { SignatureWorkflowTool } from "@/components/tools/SignatureWorkflowTool";
import { signatureExportFormat } from "@/lib/signature";
import { keepKitWork } from "@/lib/kitWork";
import type { ToolSource } from "@/components/tools/ImageToolShell";
import {
  peekWorkflowPayloadKind,
  photoLeftHere,
  setWorkflowPayload,
  WORKFLOW_GENERIC_IMAGE_KINDS,
  WORKFLOW_SIGNATURE_KINDS,
} from "@/lib/workflowHandoff";
import { ToolLimitationsNotice } from "@/components/site/ToolLimitationsNotice";
import { AlertCircle, AlertTriangle, Camera, ExternalLink, PenLine, ShieldCheck } from "lucide-react";

export function PortalResizer({
  portalId,
  displayName,
  hideDescription = false,
  compact = false,
}: {
  portalId: string;
  /** Override the shown name (sub-exam pages pass e.g. "SSC CGL"; spec stays the parent's). */
  displayName?: string;
  /**
   * Suppress the spec description when the surrounding page already prints it.
   * /exam-requirements/{exam}/ shows it in the intro, so rendering it again in
   * the embedded tool repeated the whole authority paragraph twice per page.
   */
  hideDescription?: boolean;
  /**
   * Tool only: no summary banner, no "can / cannot check" lists, no privacy
   * line. For pages that already state the requirement above the tool and
   * link one shared explainer instead of repeating the same boilerplate.
   */
  compact?: boolean;
}) {
  const spec = PORTAL_PRESETS[portalId];
  const shownName = displayName ?? spec?.name.split(" (")[0];
  // An exam that takes no photo file (noPhotoUpload) only ever shows the
  // signature workspace; a live-capture exam opens on the signature tab.
  const signatureOnly = spec?.noPhotoUpload === true && spec.sigLimitKb !== undefined;
  const defaultSubTool =
    (spec?.isLiveCapture || signatureOnly) && spec?.sigLimitKb !== undefined ? "signature" : "photo";
  // A photo handed over from another tool (e.g. the compliance checker's "Fix
  // it") must land on the photo tab even for live-capture exams, or the
  // signature tab consumes and drops it. The pending payload only exists after
  // a client-side navigation, so this can't diverge from the static HTML.
  const [activeSubTool, setActiveSubTool] = React.useState<"photo" | "signature">(() => {
    if (signatureOnly) return "signature";
    const incoming = peekWorkflowPayloadKind();
    // And a signature on the signature tab: the photo tab would drop it.
    if (incoming === "signature" && spec?.sigLimitKb !== undefined) return "signature";
    if (incoming === "photo" || incoming === "image") return "photo";
    // Back after "Continue editing": the tab that offers the file the visitor left.
    if (photoLeftHere(WORKFLOW_SIGNATURE_KINDS)) return "signature";
    return photoLeftHere(WORKFLOW_GENERIC_IMAGE_KINDS) ? "photo" : defaultSubTool;
  });

  // Keep the two inputs separate. A face photo must never be auto-loaded into
  // the signature workspace; each tab only restores its own previous source.
  const sourceByToolRef = React.useRef<Record<"photo" | "signature", ToolSource | null>>({
    photo: null,
    signature: null,
  });
  const handlePhotoSourceChange = React.useCallback((source: ToolSource | null) => {
    if (source) sourceByToolRef.current.photo = source;
  }, []);
  const handleSignatureSourceChange = React.useCallback((source: ToolSource | null) => {
    if (source) sourceByToolRef.current.signature = source;
  }, []);
  // PAN: the same application can be filed with a second agency (UTIITSL) that
  // sets its own sizes. Switching remounts the tool, so hand the file over.
  const altRoute = spec?.altRoute;
  const [useAlt, setUseAlt] = React.useState(false);
  const route = useAlt ? altRoute : undefined;
  const switchRoute = () => {
    const current = sourceByToolRef.current[activeSubTool];
    if (current) {
      setWorkflowPayload(current.file, current.file.name, {
        kind: activeSubTool,
        examId: portalId,
      });
    }
    setUseAlt((on) => !on);
  };
  /** `made`: the finished photo. The other agency's sizes would spoil it, so there the original is kept. */
  const switchSubTool = (tool: "photo" | "signature", made?: Blob) => {
    const left =
      made && !route ? new File([made], `${portalId}-photo.jpg`, { type: made.type }) : sourceByToolRef.current[activeSubTool]?.file;
    // The Exam Kit is only sent the file of the tool that is open then: it finds the other one here.
    if (tool !== activeSubTool && left) {
      keepKitWork({ examId: portalId, onAltRoute: !!route, [activeSubTool]: { file: left, turns: 0, crop: null } });
    }
    const targetSource = sourceByToolRef.current[tool];
    if (tool !== activeSubTool && targetSource) {
      setWorkflowPayload(targetSource.file, targetSource.file.name, {
        kind: tool,
        examId: portalId,
      });
    }
    setActiveSubTool(tool);
  };

  // From a finished photo, far below the tabs: the signature step opens where it can be seen.
  const toolBox = React.useRef<HTMLDivElement>(null);
  const [toSignature, setToSignature] = React.useState(false);
  React.useEffect(() => {
    if (!toSignature) return;
    setToSignature(false);
    toolBox.current?.scrollIntoView({ block: "start" });
    toolBox.current?.focus({ preventScroll: true });
  }, [toSignature]);

  // Reset only when the portal actually changes. Running this on mount too
  // switched the tab right after the photo tab had consumed a handed-over
  // photo, unmounting it and losing the file.
  const mountedPortalRef = React.useRef(portalId);
  React.useEffect(() => {
    if (mountedPortalRef.current === portalId) return;
    mountedPortalRef.current = portalId;
    setActiveSubTool(defaultSubTool);
    setUseAlt(false);
    sourceByToolRef.current = { photo: null, signature: null };
  }, [defaultSubTool, portalId]);

  // Exams that cut the photo round the head need the face finder. It starts loading with
  // the tap that opens the photo picker, so people who only read the page don't pay for it.
  const cutsPhoto =
    !!spec && (!!spec.photoAspectRatio || !!(spec.photoWidthPx && spec.photoHeightPx) || !!route);
  const finderAsked = React.useRef(false);
  const readyFaceFinder = () => {
    if (!cutsPhoto || finderAsked.current || activeSubTool !== "photo") return;
    finderAsked.current = true;
    import("@/lib/headBox")
      .then(({ preloadFaceFinder }) => preloadFaceFinder())
      .catch((err: unknown) => console.warn("[form-resizer] could not preload the face finder", err));
  };

  if (!spec) {
    return (
      <div className="flex items-center gap-2 border-l-2 border-destructive bg-destructive/5 py-3 pl-4 text-sm text-destructive">
        <AlertCircle className="h-5 w-5" />
        <span>Portal specification &quot;{portalId}&quot; not found.</span>
      </div>
    );
  }

  // Check if signature tools are required for this spec
  const hasSignature = spec.sigLimitKb !== undefined;
  const provenance = specProvenance(spec);
  const ProvenanceIcon = provenance.verified ? ShieldCheck : AlertTriangle;

  return (
    <div className="space-y-6">
      {/* Specs Summary Banner */}
      {!compact && (
        <div className="rounded-lg border border-brand bg-brand-soft/10 p-5">
          <h3 className="font-semibold text-brand text-base mb-1.5">
            {shownName} {spec.isLiveCapture ? "application workflow" : "requirements"}
          </h3>
          {!hideDescription && (
            <p className="text-sm text-muted-foreground leading-relaxed mb-3">{spec.description}</p>
          )}
          <p className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
            <ProvenanceIcon
              className={`h-3.5 w-3.5 shrink-0 ${
                provenance.verified ? "text-brand" : "text-amber-600 dark:text-amber-400"
              }`}
              strokeWidth={1.75}
            />
            <span>{provenance.label}.</span>
            {provenance.url && (
              <a
                href={provenance.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-medium text-brand hover:underline"
              >
                {provenance.verified ? "Official source" : "Source to confirm"} <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </p>
          <div className="flex flex-wrap gap-4 text-xs font-mono">
            <div className="flex items-center gap-1.5 bg-card px-2.5 py-1 rounded border border-hairline">
              <Camera className="h-3.5 w-3.5 shrink-0 text-ink-soft" strokeWidth={1.75} />
              {spec.isLiveCapture ? (
                <>Photo: live capture in the application</>
              ) : (
                <>
                  Photo: {spec.photoMinKb ? `${spec.photoMinKb}–` : ""}{spec.photoLimitKb} KB
                  {photoDimsPx(spec) && ` · ${photoDimsPx(spec)}`}
                </>
              )}
            </div>
            {hasSignature && (
              <div className="flex items-center gap-1.5 bg-card px-2.5 py-1 rounded border border-hairline">
                <PenLine className="h-3.5 w-3.5 shrink-0 text-ink-soft" strokeWidth={1.75} />
                Signature: {spec.sigMinKb ? `${spec.sigMinKb}–` : ""}{spec.sigLimitKb} KB
                {sigDimsPx(spec) && ` · ${sigDimsPx(spec)}`}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-tool Selector tabs */}
      {hasSignature && !signatureOnly && (
        <div className="flex border-b border-hairline gap-2">
          <button
            type="button"
            onClick={() => switchSubTool("photo")}
            className={`border-b-2 px-4 py-2 text-sm font-semibold transition-all -mb-[2px] ${
              activeSubTool === "photo"
                ? "border-brand text-brand"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {spec.isLiveCapture ? "Optional photo tool" : "Compress Portal Photo"}
          </button>
          <button
            type="button"
            onClick={() => switchSubTool("signature")}
            className={`border-b-2 px-4 py-2 text-sm font-semibold transition-all -mb-[2px] ${
              activeSubTool === "signature"
                ? "border-brand text-brand"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {spec.isLiveCapture ? "Prepare Signature File" : "Clean & Compress Signature"}
          </button>
        </div>
      )}

      {/* Tool Container */}
      <div ref={toolBox} tabIndex={-1} className="scroll-mt-20 focus:outline-none" onClickCapture={readyFaceFinder}>
        {activeSubTool === "photo" ? (
          <div className="space-y-3">
            {!compact && (
              <div className="px-1">
                <h4 className="text-sm font-semibold mb-1">
                  {spec.isLiveCapture ? "Optional compatibility photo tool" : "Photo Sizer"}
                </h4>
                <p className="text-xs text-muted-foreground">
                  {spec.isLiveCapture
                    ? `This stored ${spec.photoMinKb ? `${spec.photoMinKb}–` : "under "}${spec.photoLimitKb} KB target is not a current portal requirement and does not replace the live-photo step.`
                    : `Upload a prepared photograph and it is brought to ${spec.photoMinKb ? `${spec.photoMinKb}–` : "under "}${spec.photoLimitKb} KB.`}
                </p>
              </div>
            )}
            <ResizeKbTool
              key={route?.label ?? "primary"}
              allowCamera
              defaultKb={route?.photo.limitKb ?? spec.photoLimitKb}
              requiredWidth={route?.photo.widthPx ?? spec.photoWidthPx}
              requiredHeight={route?.photo.heightPx ?? spec.photoHeightPx}
              requiredAspectRatio={
                route ? route.photo.widthPx / route.photo.heightPx : spec.photoAspectRatio
              }
              sidePx={route ? undefined : spec.photoSidePx}
              faceCoverage={spec.faceCoverage}
              // The authority's own file name when it gives one, else the exam's.
              downloadName={spec.photoFileName ?? `${portalId}-photo`}
              minKb={route ? undefined : spec.photoMinKb}
              // The second route's square cuts a portrait photo most, so show the
              // cut and let it be moved: from the centre it took off foreheads.
              photoEdit={spec.photoEdit || !!route}
              cropToFit={cutsPhoto}
              frameHead={spec.photoFrameHead}
              backgroundNote={spec.photoBackgroundNote}
              densityDpi={route?.photo.dpi ?? spec.dpi}
              requirementLabel={route ? `${shownName} (${route.label})` : shownName}
              toolName={`form-resizer-${portalId}`}
              hideNextSteps={!!route}
              examWorkflow={{
                examId: portalId,
                background: spec.photoBackground,
                hasSignature,
                requiresNameDate: spec.requiresNameDate === true,
                requiresSlateNameDate: spec.requiresSlateNameDate === true,
              }}
              onSignature={
                hasSignature
                  ? (made) => {
                      switchSubTool("signature", made);
                      setToSignature(true);
                    }
                  : undefined
              }
              onSourceChange={handlePhotoSourceChange}
            />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="px-1">
              {!compact && (
                <>
                  <h4 className="text-sm font-semibold mb-1">Signature Workspace</h4>
                  <p className="text-xs text-muted-foreground">Upload a scan/photo of your signature to remove the background paper, auto-crop, and apply the selected {spec.sigMinKb ? `${spec.sigMinKb}–` : "under "}{spec.sigLimitKb} KB target.</p>
                </>
              )}
              {spec.sigCopies && spec.sigCopies > 1 && (
                <p className="mt-2 border-l-2 border-amber-500 bg-amber-50/60 p-2 text-xs font-medium text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
                  {shownName} needs your signature {spec.sigCopies} times, one below another, on one image. Sign {spec.sigCopies} times
                  in black ink on plain white paper, leave clear space between them, then photograph or scan the whole sheet.
                </p>
              )}
            </div>
            <SignatureWorkflowTool
              key={route?.label ?? "primary"}
              defaultTab="resize"
              defaultKb={route?.signature.limitKb ?? spec.sigLimitKb}
              minKb={route ? undefined : spec.sigMinKb}
              defaultPresetKey={route ? undefined : portalId}
              defaultFormat={route ? "jpeg" : signatureExportFormat(spec)}
              lockLimits={!!route}
              densityDpi={route?.signature.dpi}
              defaultInkColor={route ? "black" : undefined}
              downloadName={`${portalId}-signature`}
              autoCropDefault={true}
              onSourceChange={handleSignatureSourceChange}
            />
          </div>
        )}
      </div>

      {altRoute && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <p role="status" className="text-ink">
            {route
              ? `Set to ${altRoute.label}: photo ${altRoute.photo.widthPx} × ${altRoute.photo.heightPx} px, under ${altRoute.photo.limitKb} KB; signature under ${altRoute.signature.limitKb} KB.`
              : `Set to ${altRoute.primaryLabel}. Applying through ${altRoute.label}?`}
          </p>
          <button
            type="button"
            onClick={switchRoute}
            className="min-h-10 rounded-md border border-brand px-4 font-semibold text-brand transition-colors hover:bg-brand-soft/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Use {route ? altRoute.primaryLabel : altRoute.label} sizes
          </button>
          <a
            href={altRoute.source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-muted-foreground underline"
          >
            {altRoute.source.label}, checked {formatIsoDate(altRoute.checkedOn)}
          </a>
        </div>
      )}

      {!compact && (
        <>
          <ToolLimitationsNotice
            summary="Checks measurable file properties such as dimensions and file size. This resizer does not assess background uniformity or approximate face position, and it cannot guarantee acceptance — verify the current application instructions on the official portal."
            canCheck={[
              "Output file size and pixel dimensions shown by the resizer",
              "Whether the generated file reaches the selected size target",
            ]}
            cannotCheck={[
              "Background, expression, face position, identity, or recency",
              "Requirements not included in the selected preset",
              "The portal or reviewing authority’s final decision",
            ]}
          />

          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" strokeWidth={1.75} />
            All operations run entirely in your browser. Your images and signature scans are never uploaded or stored.
          </p>
        </>
      )}
    </div>
  );
}
