"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { READABLE_DPI, type PdfCompressResult } from "@/lib/pdfCompress";
import { sizeName } from "@/lib/pdfSizeLimit";
import { formatKb } from "@/lib/utils";

const NOTICE = "border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200";

/** What the compressor made, what it cost, and what to check before uploading. */
export function PdfCompressResultPanel({
  result,
  originalBytes,
  targetKb,
  onDownload,
  onBlackWhite,
}: {
  result: PdfCompressResult;
  originalBytes: number;
  targetKb: number;
  onDownload: () => void;
  onBlackWhite: () => void;
}) {
  const { bytes, pages, underTarget, alreadyUnder, blackWhite, imageDpi, signed } = result;
  const smaller = bytes < originalBytes;
  const pictures = imageDpi !== undefined;
  const hardToRead = pictures && imageDpi < READABLE_DPI;
  const canTryBlackWhite = pictures && !blackWhite && (hardToRead || !underTarget);

  if (alreadyUnder) {
    return (
      <div className="space-y-3 rounded-md border border-hairline bg-paper p-4 text-sm">
        <p className="font-semibold text-ink">Your PDF is {formatKb(originalBytes)}, already under {sizeName(targetKb)}</p>
        <p className="text-muted-foreground">Upload the file as it is. If your form also sets a minimum size, check that the file is above it.</p>
      </div>
    );
  }

  // Nothing to download, so nothing to say about the copy: only what the visitor's own file is.
  if (!underTarget && !smaller) {
    return (
      <div className="space-y-3 rounded-md border border-hairline bg-paper p-4 text-sm">
        <p className="font-semibold text-ink">
          Couldn&apos;t reach {sizeName(targetKb)}: {blackWhite ? "black and white doesn't" : "this tool can't"} make
          your PDF smaller than the {formatKb(originalBytes)} it already is
        </p>
        <p className="text-muted-foreground">Remove pages the form doesn&apos;t ask for, or use a larger limit if it has one.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-md border border-hairline bg-paper p-4 text-sm">
      <p className="font-semibold text-ink">
        {underTarget ? `Under ${sizeName(targetKb)}: ${formatKb(bytes)}` : `Couldn't reach ${sizeName(targetKb)}: the smallest is ${formatKb(bytes)}`}
      </p>
      <p className="text-muted-foreground">
        It was {formatKb(originalBytes)}, with {pages} {pages === 1 ? "page" : "pages"}.{" "}
        {pictures
          ? `The pages are now ${blackWhite ? "black-and-white " : ""}pictures, so their text can't be selected.`
          : "Any typed text can still be selected."}
      </p>
      {hardToRead && (
        <p className={NOTICE}>
          Small print may be hard to read at this size. Open the PDF and zoom in before you upload it.
          {canTryBlackWhite && " Black and white usually keeps print sharper at the same size."}
        </p>
      )}
      {!hardToRead && canTryBlackWhite && (
        <p className={NOTICE}>Black and white needs far fewer KB, so it may fit.</p>
      )}
      {blackWhite && (
        <p className="text-muted-foreground">
          Colour is gone. Check every page against the original for black patches, for stamps, seals or
          pencil that have disappeared, and that print on coloured bands is complete.
        </p>
      )}
      {underTarget && (
        <p className="text-muted-foreground">If your form also sets a minimum size, check that this file is above it.</p>
      )}
      {!underTarget && blackWhite && (
        <p className={NOTICE}>Remove pages the form doesn&apos;t ask for, or use a larger limit if it has one.</p>
      )}
      {signed && smaller && (
        <p className={NOTICE}>
          This PDF was digitally signed. Compressing changes the file, so the signature will no longer verify.
          If your form needs the signed original, upload that one.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {smaller && (
          <Button variant={underTarget && !hardToRead ? "cta" : "outline"} onClick={onDownload}>
            <Download className="h-4 w-4" strokeWidth={1.75} /> {underTarget ? "Download PDF" : "Download anyway"}
          </Button>
        )}
        {canTryBlackWhite && (
          <Button variant="outline" onClick={onBlackWhite}>Make it black and white</Button>
        )}
      </div>
      {canTryBlackWhite && (
        <p className="text-muted-foreground">
          Don&apos;t use black and white on pages with a face photo, a pale stamp, a watermark or white
          print on a coloured band: these can turn black or disappear.
        </p>
      )}
    </div>
  );
}
