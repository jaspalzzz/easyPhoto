"use client";

import * as React from "react";
import { FileText, LayoutGrid, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadBlob } from "@/lib/download";
import { PHOTO_NOT_TURNED } from "@/lib/toolWords";
import { generatePrintSheet, maxCopiesPerSheet, type PaperSize } from "@/lib/printSheet";
import { PrintSheetPreview } from "@/components/tool/PrintSheetPreview";
import { SidewaysNote } from "@/components/tool/SidewaysNote";
import { detectFace, NoFaceError } from "@/lib/faceDetection";
import { photoFaults } from "@/lib/makerChecks";
import { nextPaint } from "@/lib/nextPaint";
import { savingData } from "@/lib/savingData";
import type { QuarterTurns } from "@/lib/turnImage";
import { turnOn, turnPhoto, turnsToUpright, type TurnedPhoto } from "@/lib/uprightTurns";
import { setWorkflowPayload } from "@/lib/workflowHandoff";
import type { ToolSource } from "./ImageToolShell";
import type { KeptChoices } from "./ResizeKbBody";
import { ResizeKbTool } from "./ResizeKbTool";
import { preloadResizeKbBody } from "./LazyResizeKbBody";

/**
 * The passport size photo Indian job, exam and college forms ask for: head and
 * shoulders, 35 × 45 mm. Not the India passport maker, which follows the
 * close-up (face 80–85% of the frame) set for Indian missions abroad.
 */
const TOOL = "form-photo";
const PHOTO_MM = { width: 35, height: 45 };
const DPI = 300;
/** 35 × 45 mm at 300 DPI. */
const PHOTO_PX = { width: 413, height: 531 };

const PAPERS = [
  { id: "4x6", label: "4×6 inch photo paper" },
  { id: "a4", label: "A4 paper" },
] as const satisfies readonly { id: PaperSize; label: string }[];

function PrintSheet({ photo }: { photo: HTMLCanvasElement }) {
  const [paper, setPaper] = React.useState<PaperSize>("4x6");
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const copies = maxCopiesPerSheet(PHOTO_MM, { paperSize: paper });

  const download = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const sheet = await generatePrintSheet({ canvas: photo, photoMm: PHOTO_MM, paperSize: paper });
      downloadBlob(sheet, `passport-size-photos-${paper}.pdf`, TOOL);
    } catch (err) {
      console.error("[form-photo] could not make the print sheet", err);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 border-t border-hairline pt-3">
      <p className="text-sm font-semibold text-ink">Print copies</p>
      <PrintSheetPreview
        canvas={photo}
        photoMm={PHOTO_MM}
        paperSize={paper}
        label={`Print sheet preview, ${PAPERS.find((p) => p.id === paper)?.label}`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Paper size"
          value={paper}
          onChange={(e) => setPaper(e.target.value as PaperSize)}
          className="h-10 rounded-md border border-hairline-strong bg-background px-3 text-sm"
        >
          {PAPERS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <Button variant="outline" onClick={() => void download()} disabled={busy}>
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <LayoutGrid className="h-4 w-4" strokeWidth={1.75} />
          )}
          {copies} photos on one sheet (PDF)
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Print at 100% or &ldquo;Actual size&rdquo;, so each photo measures 35 × 45 mm.</p>
      {failed && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          The print sheet couldn&apos;t be made. Check your connection and try again.
        </p>
      )}
    </div>
  );
}

interface PhotoLook {
  /** What an office could refuse, in the makers' words. */
  faults: string[];
  /** Quarter turns that bring the head upright. */
  turns: QuarterTurns;
}

/**
 * The makers' own look at a photo: this page called dark glasses, a second person and a
 * head on its side fine (30 Dec 2026). Looks at the photo as chosen, or, once the visitor
 * has set the crop or no face is found in the whole of it, at the finished one. Null when
 * it couldn't look.
 */
async function lookAtPhoto(source: ToolSource, photo: HTMLCanvasElement, cropped: boolean): Promise<PhotoLook | null> {
  // The face finder is a download of about 15 MB.
  if (savingData()) return null;
  const whole = { image: source.image, size: source.size };
  const finished = { image: photo, size: photo };
  try {
    for (const { image, size } of cropped ? [finished] : [whole, finished]) {
      const face = await detectFace(image, size, 2).catch((err: unknown) => {
        if (err instanceof NoFaceError) return null;
        throw err;
      });
      if (face) return { faults: photoFaults(image, size, face), turns: await turnsToUpright(image, size, face) };
    }
    // Some faces are not found at all when they lie on their side.
    const turns = await turnsToUpright(source.image, source.size, null);
    return turns ? { faults: [], turns } : null;
  } catch (err) {
    console.warn("[form-photo] could not look at the photo", err);
    return null;
  }
}

/** Starts the look once the photo is made and can be downloaded, so nobody waits for it. */
function LookWhenMade({ photo, cropped, onMade }: { photo: HTMLCanvasElement; cropped: boolean; onMade: (photo: HTMLCanvasElement, cropped: boolean) => void }) {
  React.useEffect(() => onMade(photo, cropped), [photo, cropped, onMade]);
  return null;
}

// This tool is only opened with a photo in hand, so don't wait for idle.
void preloadResizeKbBody();

/**
 * Takes the photo handed over with setWorkflowPayload, or asks for one.
 * `onPhoto` hears about each photo chosen, so the page can reuse it.
 */
export function FormPhotoTool({ onPhoto }: { onPhoto?: (file: File) => void }) {
  const [source, setSource] = React.useState<ToolSource | null>(null);
  const [look, setLook] = React.useState<PhotoLook | "looking" | "unchecked">("looking");
  // One look for each photo, not one for every size or background made from it.
  const lookedAt = React.useRef<unknown>(null);
  const onMade = React.useCallback((photo: HTMLCanvasElement, cropped: boolean) => {
    const target = cropped ? photo : source;
    if (!source || lookedAt.current === target) return;
    lookedAt.current = target;
    setLook("looking");
    void lookAtPhoto(source, photo, cropped).then((found) => {
      if (lookedAt.current === target) setLook(found ?? "unchecked");
    });
  }, [source]);

  // A turned photo starts afresh, as if it had been chosen that way, with the size and
  // background that were asked for: a 50 KB choice went back to 100 KB (30 Dec 2026).
  const [round, setRound] = React.useState(0);
  const [turned, setTurned] = React.useState<TurnedPhoto | null>(null);
  const kept = React.useRef<KeptChoices | null>(null);
  const turning = React.useRef(false);
  const [turnFailed, setTurnFailed] = React.useState(false);
  const onPage = React.useRef<ToolSource | null>(null);
  const tool = React.useRef<HTMLDivElement>(null);
  // The button that had the focus is gone.
  React.useEffect(() => {
    if (round) tool.current?.focus({ preventScroll: true });
  }, [round]);
  const turnIt = async () => {
    if (!source) return;
    setTurnFailed(false);
    // "Turning…" shows first: turning a large photo held a slow phone for 1.5 s after the tap.
    await nextPaint();
    try {
      const next = turnOn(turned, source.file, typeof look === "object" ? look.turns : 0);
      const upright = await turnPhoto(next, turned ? undefined : source);
      // Another photo or page meanwhile: this one would turn up there.
      if (onPage.current !== source) return;
      turning.current = true;
      setTurned(next);
      setWorkflowPayload(upright, source.file.name, { kind: "photo" });
      setRound((n) => n + 1);
    } catch (err) {
      console.error("[form-photo] could not turn the photo", err);
      setTurnFailed(true);
    }
  };

  const found = typeof look === "object" ? look : null;
  const wrong = !!found && (found.turns !== 0 || found.faults.length > 0);
  const line = {
    label: "Photo",
    // Holds the line's height, so the receipt doesn't move when the look is over.
    holds: "one face found, no problem seen",
    ...(found
      ? { value: wrong ? "see the note under Download" : "one face found, no problem seen", ok: !wrong }
      : { value: look === "looking" ? "still checking…" : "not checked", ok: null, pending: look === "looking" }),
  };
  const sideways = !!found && found.turns !== 0;
  const note = (wrong || turned) && (
    <>
      {wrong && !sideways && (
        <div role="status" className="space-y-1 border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
          {found.faults.map((fault) => <p key={fault}>{fault}</p>)}
        </div>
      )}
      {(sideways || turned) && <SidewaysNote again={!sideways} onTurn={turnIt} />}
      {turnFailed && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{PHOTO_NOT_TURNED}</p>}
    </>
  );

  return (
    // Keeps its height while the turned photo opens: what is below jumped up and away again.
    <div ref={tool} tabIndex={-1} className={turned && !source ? "min-h-[150vh] focus:outline-none has-[[data-upload-error]]:min-h-0" : "focus:outline-none"}>
      <ResizeKbTool
        key={round}
        toolName={TOOL}
        downloadName="passport-size-photo"
        requirementLabel="35 × 45 mm photo"
        defaultKb={100}
        minField
        quickSizes
        requiredWidth={PHOTO_PX.width}
        requiredHeight={PHOTO_PX.height}
        requiredAspectRatio={PHOTO_MM.width / PHOTO_MM.height}
        densityDpi={DPI}
        photoEdit
        frameHead
        autoMake
        actionLabel="Make my photo"
        allowCamera
        onSourceChange={(chosen) => {
          onPage.current = chosen;
          setSource(chosen);
          setLook("looking");
          lookedAt.current = null;
          if (chosen) {
            turning.current = false;
            onPhoto?.(chosen.file);
          } else if (!turning.current) {
            // The next photo may be for another form.
            kept.current = null;
            setTurned(null);
          }
        }}
        photoLook={{ line, note, kept }}
        afterDownload={(photo, cropped) => (
          <>
            <LookWhenMade photo={photo} cropped={cropped} onMade={onMade} />
            <PrintSheet photo={photo} />
          </>
        )}
        nextSteps={[
          {
            slug: "photo-with-name-date",
            label: "Add your name and date",
            hint: "For forms that ask for them printed on the photo",
            icon: <FileText className="h-4 w-4" strokeWidth={1.75} />,
          },
        ]}
      />
    </div>
  );
}
