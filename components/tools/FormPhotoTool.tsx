"use client";

import * as React from "react";
import { FileText, LayoutGrid, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadBlob } from "@/lib/download";
import { generatePrintSheet, maxCopiesPerSheet, type PaperSize } from "@/lib/printSheet";
import { PrintSheetPreview } from "@/components/tool/PrintSheetPreview";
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

// This tool is only opened with a photo in hand, so don't wait for idle.
void preloadResizeKbBody();

/**
 * Takes the photo handed over with setWorkflowPayload, or asks for one.
 * `onPhoto` hears about each photo chosen, so the page can reuse it.
 */
export function FormPhotoTool({ onPhoto }: { onPhoto?: (file: File) => void }) {
  return (
    <ResizeKbTool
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
      onSourceChange={(source) => {
        if (source) onPhoto?.(source.file);
      }}
      afterDownload={(photo) => <PrintSheet photo={photo} />}
      nextSteps={[
        {
          slug: "photo-with-name-date",
          label: "Add your name and date",
          hint: "For forms that ask for them printed on the photo",
          icon: <FileText className="h-4 w-4" strokeWidth={1.75} />,
        },
      ]}
    />
  );
}
