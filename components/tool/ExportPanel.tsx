"use client";

import * as React from "react";
import { useNumericField } from "@/components/tool/useNumericField";
import Link from "next/link";
import { Download, Printer, Globe, LayoutGrid, Loader2, Share2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToolLimitationsNotice } from "@/components/site/ToolLimitationsNotice";
import { effectivePrintMm, formatFileSize, type CountrySpec } from "@/lib/countrySpecs";
import type { Preset } from "@/store/useToolStore";
import { isPrintSizeNote } from "@/lib/headPositioning";
import { compressToCap, encode } from "@/lib/compress";
import { generatePrintSheet, getSheetLayout, maxCopiesPerSheet } from "@/lib/printSheet";
import { PrintSheetPreview } from "@/components/tool/PrintSheetPreview";
import { downloadBlob as download, shareFile } from "@/lib/download";
import { setBlobDensityDpi } from "@/lib/jpegDensity";
import { setPngBlobDensityDpi } from "@/lib/pngDensity";
import { formatKb } from "@/lib/utils";
import { useWorkflowHandoff } from "@/components/site/useWorkflowHandoff";
import { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";

interface ExportPanelProps {
  spec: CountrySpec;
  print: Preset;
  digital: Preset;
  /** The photo is being made again: no download until it matches the screen. */
  updating?: boolean;
  /** The crop box is open: what it shows isn't in the files until it is applied. */
  cropping?: boolean;
  /** The photo check, below the main download. */
  check: React.ReactNode;
  /** What is wrong with the photo, above the main download. Nothing when all is well. */
  warnings?: React.ReactNode;
  /** What must be known before this photo is used, in the row of the main download. */
  notice?: React.ReactNode;
  /** The main download, for bringing it onto the screen. */
  mainDownload?: React.Ref<HTMLDivElement>;
}

/** The DPI at which the picture prints at the document's own size. */
const printDpiOf = (canvas: HTMLCanvasElement, heightMm: number) => Math.round((canvas.height / heightMm) * 25.4);

export function ExportPanel({ spec, print, digital, updating = false, cropping = false, check, warnings, notice, mainDownload }: ExportPanelProps) {
  const [busy, setBusy] = React.useState<string | null>(null);
  const [digitalInfo, setDigitalInfo] = React.useState<
    { text: string; warn: boolean } | null
  >(null);

  // Print Sheet Customizer States
  const [paperSize, setPaperSize] = React.useState<"4x6" | "5x7" | "a4" | "letter">("4x6");
  const [marginMm, setMarginMm] = React.useState(4);
  const [gapMm, setGapMm] = React.useState(3);

  const allowed = spec.digital.fileSizeKb;
  const base = spec.fileBase ?? `${spec.id}-passport`;
  const photoMm = effectivePrintMm(spec);
  
  // Calculate dynamic capacity based on custom margins and size
  const maxCapacity = maxCopiesPerSheet(photoMm, { paperSize, marginMm, gapMm });
  const [copies, setCopies] = React.useState(() => maxCapacity);
  const copiesField = useNumericField(copies, setCopies, { min: 1, max: maxCapacity });

  // Keep copies count locked to maximum capacity when layout size changes
  React.useEffect(() => {
    setCopies(maxCapacity);
  }, [maxCapacity]);

  // Live sheet-layout preview — same grid math generatePrintSheet() uses, so
  // what the user sees here matches the PDF exactly (not a rough approximation).
  const sheetLayout = React.useMemo(
    () => getSheetLayout(photoMm, { paperSize, marginMm, gapMm }),
    [photoMm.width, photoMm.height, paperSize, marginMm, gapMm]
  );
  const onPrintJpg = async () => {
    setBusy("print-jpg");
    try {
      const blob = await setBlobDensityDpi(await encode(print.canvas, "image/jpeg", 0.95), print.dpi);
      download(blob, `${base}-print-${print.dpi}dpi.jpg`, "passport-photo");
    } finally {
      setBusy(null);
    }
  };

  const onPrintPng = async () => {
    setBusy("print-png");
    try {
      const blob = await setPngBlobDensityDpi(await encode(print.canvas, "image/png"), print.dpi);
      download(blob, `${base}-print-${print.dpi}dpi.png`, "passport-photo");
    } finally {
      setBusy(null);
    }
  };

  const onSheet = async () => {
    if (copies < 1) return;
    setBusy("sheet");
    try {
      const blob = await generatePrintSheet({
        canvas: print.canvas,
        photoMm,
        copies,
        paperSize,
        marginMm,
        gapMm,
      });
      download(blob, `${base}-${paperSize}-print-sheet.pdf`, "passport-photo");
    } finally {
      setBusy(null);
    }
  };

  const [digitalBlob, setDigitalBlob] = React.useState<Blob | null>(null);

  const digitalDpi = printDpiOf(digital.canvas, photoMm.height);

  // The photo changed: the saved file, its size line and Share are of the old one.
  React.useEffect(() => {
    setDigitalBlob(null);
    setDigitalInfo(null);
  }, [digital]);

  const onDigital = async () => {
    setBusy("digital");
    setDigitalInfo(null);
    try {
      if (allowed) {
        const res = await compressToCap(digital.canvas, allowed.max, {
          minKb: allowed.min,
          minDimensions: spec.digital.pxMin,
          densityDpi: digitalDpi,
        });
        setDigitalBlob(res.blob);
        download(res.blob, `${base}-digital.jpg`, "passport-photo");
        const downscaled =
          res.scale < 1 ? `, resized to ${res.width}×${res.height}px` : "";
        setDigitalInfo(
          res.underCap
            ? {
                text: `${formatKb(res.bytes)} (allowed: ${formatFileSize(allowed)}${downscaled})`,
                warn: false,
              }
            : {
                text: `${formatKb(res.bytes)}. Can't get under the ${allowed.max} KB cap without going below the required ${spec.digital.pxMin?.width}×${spec.digital.pxMin?.height}px minimum. Use a simpler background or check the portal's limits.`,
                warn: true,
              }
        );
      } else {
        const blob = await setBlobDensityDpi(await encode(digital.canvas, "image/jpeg", 0.92), digitalDpi);
        setDigitalBlob(blob);
        download(blob, `${base}-digital.jpg`, "passport-photo");
        setDigitalInfo({
          text: `${formatKb(blob.size)} (no portal size cap on record)`,
          warn: false,
        });
      }
    } finally {
      setBusy(null);
    }
  };

  const [handoff, handoffNote] = useWorkflowHandoff("photo", digital);
  /** "Compress this photo" opens the next tool with this photo already in it. */
  const carryPhoto = async (e: React.MouseEvent, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (updating) return;
    const photo = await setBlobDensityDpi(await encode(digital.canvas, "image/jpeg", 0.95), digitalDpi);
    handoff(photo, `${base}.jpg`, href);
  };

  const onShareDigital = async () => {
    if (!digitalBlob) return;
    await shareFile(digitalBlob, `${base}-digital.jpg`, "Passport photo for upload");
  };

  const locked = busy !== null || updating || cropping;
  const cropFirst = (id: string) =>
    cropping && <p id={id} className="w-full text-sm font-medium">Press Apply crop or Cancel first.</p>;

  const printSizeNote = print.result.warnings.find(isPrintSizeNote);

  return (
    <div className="space-y-3.5">
      {warnings}

      <h3 className="eyebrow">Download</h3>

      {/* Online upload — first on mobile; this is the primary need for portal applicants */}
      <div className="rounded-md border border-hairline">
        <div className="flex items-center gap-2 border-b border-hairline px-3 py-2 text-[14px] font-semibold">
          <Globe className="h-4 w-4 text-ink-soft" strokeWidth={1.75} /> Online upload
        </div>
        <div className="px-3 py-3">
          <div ref={mainDownload} className="flex scroll-mb-40 flex-wrap items-center gap-2">
            <div className="flex w-full items-center gap-3">
              {/* On a phone the large picture is above the screen by now, so the one to
                  check comes with Download, as on the exam pages. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={print.previewUrl}
                alt=""
                className="h-auto w-[72px] shrink-0 rounded-sm ring-1 ring-hairline-strong md:hidden"
                style={{ aspectRatio: `${photoMm.width} / ${photoMm.height}` }}
              />
              <p className="spec min-w-0 normal-case tracking-[0.06em]">
                {digital.result.output.width}×{digital.result.output.height}px ·{" "}
                {digitalDpi} dpi{allowed ? ` · ${formatFileSize(allowed)}` : ""}
              </p>
            </div>
            {notice}
            {cropFirst("crop-first-upload")}
            <Button
              id="digital-jpg-download-btn"
              aria-describedby={cropping ? "crop-first-upload" : undefined}
              variant="cta"
              // Grows with large text instead of cutting its words off.
              className="h-auto min-h-10 w-full flex-wrap gap-y-0 whitespace-normal px-0.5 py-2 sm:w-auto sm:px-4"
              onClick={onDigital}
              disabled={locked}
              aria-busy={busy === "digital"}
              aria-label={busy === "digital" ? "Generating JPG for upload…" : "Download JPG for upload"}
            >
              {busy === "digital" ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> : <Download className="h-4 w-4" strokeWidth={1.75} />} Download JPG for upload
            </Button>
            {digitalBlob && !cropping && "share" in navigator && (
              <Button
                size="sm"
                variant="outline"
                onClick={onShareDigital}
                aria-label="Share JPG for upload"
              >
                <Share2 className="h-4 w-4" strokeWidth={1.75} /> Share
              </Button>
            )}
          </div>
          {digitalInfo && (
            <p
              className={`mt-2 text-xs leading-relaxed ${
                digitalInfo.warn ? "text-amber-700" : "text-muted-foreground"
              }`}
            >
              {digitalInfo.text}
            </p>
          )}
        </div>
      </div>

      {digitalBlob && !cropping && (
        <WorkflowNextSteps
          getBlob={async () => digitalBlob}
          filename={`${base}-digital.jpg`}
          assetKind="photo"
          // No compliance pre-check step here: that checker measures files
          // against EXAM specs, so a correct passport photo handed to it was
          // judged against SSC's 50 KB limit and flagged red. The maker's own
          // CompliancePanel already checks this photo against its country spec.
          steps={[
            {
              slug: "resize-kb",
              label: "Adjust the file size",
              hint: "Carry this photo into a different portal KB target",
              icon: <Minimize2 className="h-4 w-4" strokeWidth={1.75} />,
            },
          ]}
        />
      )}

      {check}

      <div className="rounded-md border border-hairline">
        <div className="flex items-center gap-2 border-b border-hairline px-3 py-2 text-[14px] font-semibold">
          <Printer className="h-4 w-4 text-ink-soft" strokeWidth={1.75} /> Print
        </div>
        <div className="px-3 py-3">
          <p className="spec mb-2.5 normal-case tracking-[0.06em]">
            {print.result.output.width}×{print.result.output.height}px ·{" "}
            {print.dpi} dpi · {photoMm.width}×{photoMm.height}mm
          </p>
          <div className="flex flex-wrap gap-2">
            {cropFirst("crop-first-print")}
            <Button
              id="print-jpg-download-btn"
              aria-describedby={cropping ? "crop-first-print" : undefined}
              size="sm"
              variant="outline"
              onClick={onPrintJpg}
              disabled={locked}
              aria-busy={busy === "print-jpg"}
              aria-label={busy === "print-jpg" ? "Generating JPG…" : "Download JPG"}
            >
              {busy === "print-jpg" ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> : <Download className="h-4 w-4" strokeWidth={1.75} />} JPG
            </Button>
            <Button
              id="print-png-download-btn"
              aria-describedby={cropping ? "crop-first-print" : undefined}
              size="sm"
              variant="outline"
              onClick={onPrintPng}
              disabled={locked}
              aria-busy={busy === "print-png"}
              aria-label={busy === "print-png" ? "Generating PNG…" : "Download PNG"}
            >
              {busy === "print-png" ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> : <Download className="h-4 w-4" strokeWidth={1.75} />} PNG
            </Button>
          </div>
        </div>

        {printSizeNote && <p className="px-3 pb-3 text-xs leading-relaxed text-muted-foreground">{printSizeNote}</p>}

        {/* Printable sheet customizer settings */}
        <div className="pt-3.5 pb-4 px-3 border-t border-hairline space-y-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-ink-soft block">
            PDF Print Sheet Layout
          </span>

          {/* Live preview — mirrors generatePrintSheet()'s exact tile placement,
              so what's shown here is what the downloaded PDF looks like. */}
          <PrintSheetPreview
            canvas={print.canvas}
            photoMm={photoMm}
            paperSize={paperSize}
            marginMm={marginMm}
            gapMm={gapMm}
            copies={copies}
          />
          <p className="text-center text-xs text-muted-foreground">
            {sheetLayout.cols}×{sheetLayout.rows} grid on{" "}
            {paperSize === "4x6" ? "4×6″" : paperSize === "5x7" ? "5×7″" : paperSize === "a4" ? "A4" : "Letter"} ·{" "}
            {copies} of {maxCapacity} slots used
          </p>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <label className="block">
              <span className="text-muted-foreground block mb-0.5 text-xs">Paper Size</span>
              <select
                id="print-sheet-paper-size"
                value={paperSize}
                onChange={(e) => setPaperSize(e.target.value as "4x6" | "5x7" | "a4" | "letter")}
                className="w-full rounded border border-hairline bg-background p-1 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-brand"
              >
                <option value="4x6">4×6″ Photo Sheet</option>
                <option value="5x7">5×7″ Photo Sheet</option>
                <option value="a4">A4 Page</option>
                <option value="letter">Letter Page</option>
              </select>
            </label>

            <label className="block">
              <span className="text-muted-foreground block mb-0.5 text-xs">Copies ({copies})</span>
              <input
                id="print-sheet-copies-input"
                type="text"
                {...copiesField}
                className="w-full rounded border border-hairline bg-background p-1 text-xs font-semibold font-mono focus:outline-none focus:ring-1 focus:ring-brand"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="text-muted-foreground block mb-0.5 text-xs uppercase font-semibold">Margin: {marginMm}mm</span>
              <input
                id="print-sheet-margin-slider"
                type="range"
                min={4}
                max={20}
                value={marginMm}
                onChange={(e) => setMarginMm(Number(e.target.value))}
                className="w-full accent-brand"
              />
            </label>
            <label className="block">
              <span className="text-muted-foreground block mb-0.5 text-xs uppercase font-semibold">Gap: {gapMm}mm</span>
              <input
                id="print-sheet-gap-slider"
                type="range"
                min={0}
                max={10}
                value={gapMm}
                onChange={(e) => setGapMm(Number(e.target.value))}
                className="w-full accent-brand"
              />
            </label>
          </div>

          {maxCapacity > 0 && (
            <Button
              id="print-sheet-pdf-download-btn"
              aria-describedby={cropping ? "crop-first-print" : undefined}
              size="sm"
              className="flex h-auto min-h-8 w-full items-center justify-center gap-1.5 whitespace-normal py-1.5"
              onClick={onSheet}
              disabled={locked}
              aria-busy={busy === "sheet"}
              aria-label={busy === "sheet" ? "Generating PDF Print Sheet…" : `Download PDF Print Sheet (${copies} copies)`}
            >
              {busy === "sheet" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
              ) : (
                <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              Download PDF Print Sheet ({copies} copies)
            </Button>
          )}
        </div>
      </div>

      {!spec.informal && <ToolLimitationsNotice />}

      {/* Cross-promotion CTA */}
      {!cropping && <div className="rounded-md border border-hairline-strong bg-brand/5 p-3.5 text-xs space-y-1.5 mt-1.5">
        <span className="font-semibold text-brand block">Need a specific file size?</span>
        <p className="text-muted-foreground leading-normal">
          If your application portal has a strict file-size limit, compress this photo to an exact target (e.g., 20 KB or 50 KB) in one click.
        </p>
        <div className="flex flex-wrap gap-1.5 pt-1">
          <Link
            id="promo-compress-20kb"
            href="/tools/resize-kb/?target=20"
            onClick={(e) => void carryPhoto(e, "/tools/resize-kb/?target=20")}
            className="inline-flex min-h-10 items-center rounded-md px-3 py-2 bg-card border border-hairline hover:bg-accent/50 font-medium text-xs text-foreground transition-colors"
          >
            Compress to 20 KB
          </Link>
          <Link
            id="promo-compress-50kb"
            href="/tools/resize-kb/?target=50"
            onClick={(e) => void carryPhoto(e, "/tools/resize-kb/?target=50")}
            className="inline-flex min-h-10 items-center rounded-md px-3 py-2 bg-card border border-hairline hover:bg-accent/50 font-medium text-xs text-foreground transition-colors"
          >
            Compress to 50 KB
          </Link>
          <Link
            id="promo-compress-custom"
            href="/tools/resize-kb/"
            onClick={(e) => void carryPhoto(e, "/tools/resize-kb/")}
            className="inline-flex min-h-10 items-center rounded-md px-3 py-2 bg-card border border-hairline hover:bg-accent/50 font-medium text-xs text-brand transition-colors"
          >
            Custom Size
          </Link>
        </div>
        {handoffNote}
      </div>}
    </div>
  );
}
