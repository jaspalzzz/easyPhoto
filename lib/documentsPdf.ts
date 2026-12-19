/**
 * Documents → one PDF under a KB limit, for the Exam Application Kit
 * (certificates, marksheets, ID proofs). Runs in the browser; nothing is
 * uploaded.
 *
 * - Images only: the bulk PDF builder (lib/bulkProcess.ts), which fits every
 *   page to an equal share of the limit and leaves out unreadable files.
 * - Any PDF in the mix: each image becomes a page, every PDF's pages are copied
 *   in order without loss (pdf-lib), and only if the result is over the limit
 *   is it re-rendered smaller (lib/pdfCompress.ts). That re-render saves pages
 *   as pictures, so the result says so (their text can no longer be selected).
 *
 * Never degrades silently (CLAUDE.md §4): a result over the limit, a skipped
 * file, a locked PDF or too many pages each come back as a plain message.
 */
import { DEFAULT_BULK_SETTINGS } from "./bulk";
import { buildPdf } from "./bulkProcess";
import { imagesToPdf } from "./imagesToPdf";
import { compressPdfToTarget } from "./pdfCompress";
import { loadPdfForEditing, PdfEncryptedError, PdfTooLargeError } from "./pdfToImages";
import { kbCapBytes } from "./utils";

export const DOCUMENT_PROBLEMS = {
  locked: (name: string) =>
    `${name} is password-protected or locked. Save a copy without a password, then add it again.`,
  tooManyPages: (pages: number, max: number) =>
    `These come to ${pages} pages; up to ${max} can be made smaller at a time. Make two PDFs instead.`,
  nothingReadable: "Couldn't read any of these files. Save them again as JPG, PNG or PDF, then add them again.",
  overCap: (kb: number) =>
    `The PDF couldn't get under ${kb} KB. Try a larger limit or fewer pages.`,
} as const;

export interface DocumentsPdfResult {
  /** Null when no PDF could be made at all; `problem` says why. */
  blob: Blob | null;
  pages: number;
  /** True when the PDF is at or under the limit. */
  underCap: boolean;
  problem: string | null;
  /** Files left out because they couldn't be read. */
  skipped: string[];
  /** Pages were re-rendered as pictures to fit: text can't be selected. */
  flattened: boolean;
  /** Some pages only fit by lowering quality a lot. */
  qualityReduced: boolean;
}

export function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

const empty = (problem: string, skipped: string[] = []): DocumentsPdfResult => ({
  blob: null,
  pages: 0,
  underCap: false,
  problem,
  skipped,
  flattened: false,
  qualityReduced: false,
});

/** Where a run is, for the progress line. */
export type DocumentsProgress =
  | { stage: "pages"; done: number; total: number }
  | { stage: "adding"; done: number; total: number }
  | { stage: "shrinking" };

/** Make one PDF of `files`, in order, at or under `maxKb`. */
export async function documentsToPdf(
  files: readonly File[],
  maxKb: number,
  signal?: AbortSignal,
  onProgress: (progress: DocumentsProgress) => void = () => {},
): Promise<DocumentsPdfResult> {
  if (!files.some(isPdfFile)) {
    const made = await buildPdf(
      files,
      { ...DEFAULT_BULK_SETTINGS, output: "pdf", maxKb },
      ({ done, total }) => onProgress({ stage: "pages", done, total }),
      signal,
    );
    return {
      blob: made.blob,
      pages: made.pages,
      underCap: made.ok,
      // The bulk wording speaks of images; these are documents.
      problem: made.blob
        ? made.ok ? null : DOCUMENT_PROBLEMS.overCap(maxKb)
        : made.problem ? DOCUMENT_PROBLEMS.nothingReadable : null,
      skipped: made.skipped,
      flattened: false,
      qualityReduced: made.qualityReduced,
    };
  }

  const { PDFDocument } = await import("pdf-lib");
  const out = await PDFDocument.create();
  const skipped: string[] = [];
  for (const [index, file] of files.entries()) {
    if (signal?.aborted) return empty("", skipped);
    onProgress({ stage: "adding", done: index, total: files.length });
    try {
      const source = isPdfFile(file)
        ? await loadPdfForEditing(file)
        : await PDFDocument.load(await (await imagesToPdf([file])).arrayBuffer());
      const pages = await out.copyPages(source, source.getPageIndices());
      pages.forEach((p) => out.addPage(p));
    } catch (error) {
      if (error instanceof PdfEncryptedError) return empty(DOCUMENT_PROBLEMS.locked(file.name), skipped);
      console.error("[documents-pdf] could not add a file", error);
      skipped.push(file.name);
    }
  }
  const pages = out.getPageCount();
  if (pages === 0) return empty(DOCUMENT_PROBLEMS.nothingReadable, skipped);

  const merged = new File([(await out.save()) as BlobPart], "documents.pdf", { type: "application/pdf" });
  if (merged.size <= kbCapBytes(maxKb)) {
    return { blob: merged, pages, underCap: true, problem: null, skipped, flattened: false, qualityReduced: false };
  }

  if (signal?.aborted) return empty("", skipped);
  onProgress({ stage: "shrinking" });
  try {
    const fitted = await compressPdfToTarget(merged, maxKb);
    return {
      blob: fitted.blob,
      pages,
      underCap: fitted.underTarget,
      problem: fitted.underTarget ? null : DOCUMENT_PROBLEMS.overCap(maxKb),
      skipped,
      flattened: fitted.imageDpi !== undefined,
      qualityReduced: false,
    };
  } catch (error) {
    if (error instanceof PdfTooLargeError) {
      return empty(DOCUMENT_PROBLEMS.tooManyPages(error.totalPages, error.maxPages), skipped);
    }
    throw error;
  }
}
