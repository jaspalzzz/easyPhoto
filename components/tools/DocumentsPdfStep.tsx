"use client";

import * as React from "react";
import { Download, FileStack, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadBlob } from "@/lib/download";
import { deviceClass, track } from "@/lib/analytics";
import { formatKb } from "@/lib/utils";
import type { DocumentsPdfResult, DocumentsProgress } from "@/lib/documentsPdf";

/**
 * Exam Application Kit, after the photo and signature: certificates and other
 * documents into one PDF under the form's KB limit. The PDF code loads only
 * when the visitor makes one.
 */

const TOOL = "exam-documents-pdf";
const DEFAULT_LIMIT_KB = "200";
const MAX_LIMIT_KB = 100_000;
const INPUT = "h-10 w-full rounded-md border border-hairline-strong bg-background px-3 font-mono text-[14px]";
const NOTICE = "border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200";

function isDocument(file: File): boolean {
  return (
    file.type.startsWith("image/") ||
    file.type === "application/pdf" ||
    /\.(pdf|heic|heif|jpe?g|png|webp)$/i.test(file.name)
  );
}

export function parseLimitKb(text: string): number | null {
  const raw = text.trim();
  if (!/^\d{1,6}$/.test(raw)) return null;
  const kb = Number(raw);
  return kb >= 1 && kb <= MAX_LIMIT_KB ? kb : null;
}

function progressText(p: DocumentsProgress | null): string {
  if (!p) return "Making the PDF…";
  if (p.stage === "shrinking") return "Making the pages smaller to fit. This can take a minute on a phone…";
  return `${p.stage === "pages" ? "Page" : "File"} ${Math.min(p.done + 1, p.total)} of ${p.total}…`;
}

/** Analytics reason for a result that isn't a clean success. */
function failureReason(made: DocumentsPdfResult): "over-cap" | "decode" | "some-failed" | "locked" {
  if (!made.blob) return made.skipped.length ? "decode" : "locked";
  if (!made.underCap) return "over-cap";
  return "some-failed";
}

export function DocumentsPdfStep() {
  const [files, setFiles] = React.useState<File[]>([]);
  const [notAdded, setNotAdded] = React.useState<string[]>([]);
  const [limit, setLimit] = React.useState(DEFAULT_LIMIT_KB);
  const [running, setRunning] = React.useState(false);
  const [progress, setProgress] = React.useState<DocumentsProgress | null>(null);
  const [result, setResult] = React.useState<DocumentsPdfResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const addRef = React.useRef<HTMLButtonElement>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const limitKb = parseLimitKb(limit);

  React.useEffect(() => () => abortRef.current?.abort(), []);

  const clearOutput = () => {
    setResult(null);
    setError(null);
  };

  const add = (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    const ok = picked.filter(isDocument);
    setNotAdded(picked.filter((f) => !isDocument(f)).map((f) => f.name));
    if (ok.length) {
      setFiles((f) => [...f, ...ok]);
      clearOutput();
    }
  };

  const remove = (index: number) => {
    setFiles((f) => f.filter((_, i) => i !== index));
    clearOutput();
    // The removed row's button is gone: keep keyboard focus in the box.
    addRef.current?.focus();
  };

  const cancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
    setProgress(null);
  };

  const make = async () => {
    if (running || !limitKb || files.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setProgress(null);
    clearOutput();
    const device = deviceClass();
    const started = performance.now();
    track({ name: "tool_start", tool: TOOL, device });
    try {
      const { documentsToPdf } = await import("@/lib/documentsPdf");
      const made = await documentsToPdf(files, limitKb, controller.signal, setProgress);
      if (controller.signal.aborted) return;
      setResult(made);
      track(made.blob && made.underCap && made.skipped.length === 0
        ? { name: "tool_success", tool: TOOL, device, ms: Math.round(performance.now() - started) }
        : { name: "tool_failure", tool: TOOL, device, reason: failureReason(made) });
    } catch (e) {
      if (controller.signal.aborted) return;
      console.error("[documents-pdf] failed", e);
      setError("Something went wrong while making the PDF. Close other tabs and try again, or try fewer files.");
      track({ name: "tool_failure", tool: TOOL, device, reason: "crash" });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setRunning(false);
        setProgress(null);
      }
    }
  };

  const fits = !!result?.blob && result.underCap;
  const overLimit = !!result?.blob && !result.underCap;

  return (
    <section aria-labelledby="documents-pdf-title" className="space-y-3 rounded-lg border border-hairline bg-paper p-4 text-sm">
      <div>
        <h4 id="documents-pdf-title" className="flex items-center gap-2 font-semibold text-ink">
          <FileStack className="h-4 w-4 text-brand" strokeWidth={1.75} /> Certificates and other documents
        </h4>
        <p className="mt-1 text-muted-foreground">
          Add photos or scans of certificates, marksheets or other documents, or PDFs. They become one PDF under the limit the form states, in the order you add them.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-36">
          <label htmlFor="documents-pdf-limit" className="eyebrow mb-1 block">PDF under (KB)</label>
          <input
            id="documents-pdf-limit"
            inputMode="numeric"
            className={INPUT}
            value={limit}
            disabled={running}
            aria-invalid={limitKb === null}
            aria-describedby={limitKb === null ? "documents-pdf-limit-error" : undefined}
            onChange={(e) => {
              setLimit(e.target.value);
              clearOutput();
            }}
          />
        </div>
        <Button ref={addRef} variant="outline" onClick={() => inputRef.current?.click()} disabled={running}>
          <Plus className="h-4 w-4" strokeWidth={1.75} /> {files.length ? "Add more" : "Choose files"}
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,.heic,.heif,application/pdf,.pdf"
          aria-label="Choose documents"
          className="hidden"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {limitKb === null && (
        <p id="documents-pdf-limit-error" className="text-destructive">
          Type the limit as whole KB from 1 to 1,00,000.
        </p>
      )}
      {notAdded.length > 0 && (
        <p className={NOTICE} role="alert">
          Not added, because only photos and PDFs can go in: {notAdded.join(", ")}
        </p>
      )}

      {files.length > 0 && (
        <ol className="max-w-xl space-y-1">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-md border border-hairline bg-background px-3 py-1.5">
              <span className="min-w-0 truncate">
                <span aria-hidden="true" className="mr-2 font-mono text-xs text-muted-foreground">{i + 1}</span>
                {f.name}
              </span>
              <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => remove(i)} disabled={running} aria-label={`Remove ${f.name}`}>
                <X className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ol>
      )}

      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {/* Outline: the kit's own ZIP stays the one orange button until a PDF that fits is ready.
              aria-disabled, not disabled, so keyboard focus stays here while it works. */}
          <Button variant="outline" onClick={make} aria-disabled={running || !limitKb} disabled={!running && !limitKb}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileStack className="h-4 w-4" strokeWidth={1.75} />}
            {running ? "Making the PDF…" : "Make the PDF"}
          </Button>
          {running && (
            <Button variant="ghost" onClick={cancel}>
              Cancel
            </Button>
          )}
        </div>
      )}

      {/* Always present, so screen readers announce what appears in it. */}
      <div role="status" aria-live="polite" className="space-y-2">
        {running && <p className="text-muted-foreground">{progressText(progress)}</p>}
        {error && <p className="border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-destructive">{error}</p>}
        {result?.problem && <p className={NOTICE}>{result.problem}</p>}
        {result && result.skipped.length > 0 && (
          <p className={NOTICE}>Left out because they couldn&apos;t be read: {result.skipped.join(", ")}</p>
        )}
        {fits && result?.blob && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <p className="spec normal-case tracking-[0.04em]">
                {result.pages} {result.pages === 1 ? "page" : "pages"} · {formatKb(result.blob.size)}
              </p>
              <Button variant="cta" onClick={() => downloadBlob(result.blob!, "documents.pdf", TOOL)}>
                <Download className="h-4 w-4" strokeWidth={1.75} /> Download the PDF
              </Button>
            </div>
            {(result.flattened || result.qualityReduced) && (
              <p className="text-muted-foreground">
                {result.flattened
                  ? "To fit, each page was saved as a picture, so its text can't be selected. Open the PDF and check every page is easy to read."
                  : "Quality had to drop a lot on some pages to fit. Open the PDF and check every page is still clear."}
              </p>
            )}
          </>
        )}
        {overLimit && result?.blob && limitKb && (
          <>
            <p className="text-muted-foreground">
              The smallest copy it could make is {formatKb(result.blob.size)}, at the lowest quality, so some pages may be hard to read.
            </p>
            <Button variant="outline" onClick={() => downloadBlob(result.blob!, "documents.pdf", TOOL)}>
              <Download className="h-4 w-4" strokeWidth={1.75} /> Download anyway ({formatKb(result.blob.size)}, over {limitKb} KB)
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
