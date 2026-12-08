"use client";

import * as React from "react";
import { Download, FileStack, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadBlob } from "@/lib/download";
import { deviceClass, track } from "@/lib/analytics";
import { formatKb } from "@/lib/utils";
import type { DocumentsPdfResult } from "@/lib/documentsPdf";

/**
 * Exam Application Kit, after the photo and signature: certificates and other
 * documents into one PDF under the form's KB limit. The PDF code loads only
 * when the visitor makes one.
 */

const TOOL = "exam-documents-pdf";
const DEFAULT_LIMIT_KB = "200";
const MAX_LIMIT_KB = 100_000;
const INPUT = "h-10 w-full rounded-md border border-hairline-strong bg-background px-3 font-mono text-[14px]";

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

export function DocumentsPdfStep() {
  const [files, setFiles] = React.useState<File[]>([]);
  const [limit, setLimit] = React.useState(DEFAULT_LIMIT_KB);
  const [running, setRunning] = React.useState(false);
  const [result, setResult] = React.useState<DocumentsPdfResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const limitKb = parseLimitKb(limit);

  const add = (list: FileList | null) => {
    const more = Array.from(list ?? []).filter(isDocument);
    if (more.length) {
      setFiles((f) => [...f, ...more]);
      setResult(null);
      setError(null);
    }
  };

  const remove = (index: number) => {
    setFiles((f) => f.filter((_, i) => i !== index));
    setResult(null);
  };

  const make = async () => {
    if (!limitKb || files.length === 0) return;
    setRunning(true);
    setResult(null);
    setError(null);
    const device = deviceClass();
    const started = performance.now();
    track({ name: "tool_start", tool: TOOL, device });
    try {
      const { documentsToPdf } = await import("@/lib/documentsPdf");
      const made = await documentsToPdf(files, limitKb);
      setResult(made);
      track(made.blob && made.underCap && made.skipped.length === 0
        ? { name: "tool_success", tool: TOOL, device, ms: Math.round(performance.now() - started) }
        : { name: "tool_failure", tool: TOOL, device, reason: made.blob ? "over-cap" : "decode" });
    } catch (e) {
      console.error("[documents-pdf] failed", e);
      setError("Something went wrong while making the PDF. Close other tabs and try again, or try fewer files.");
      track({ name: "tool_failure", tool: TOOL, device, reason: "crash" });
    } finally {
      setRunning(false);
    }
  };

  return (
    <section aria-labelledby="documents-pdf-title" className="space-y-3 rounded-lg border border-hairline bg-paper p-4 text-sm">
      <div>
        <h4 id="documents-pdf-title" className="flex items-center gap-2 font-semibold text-ink">
          <FileStack className="h-4 w-4 text-brand" strokeWidth={1.75} /> Certificates and other documents
        </h4>
        <p className="mt-1 text-muted-foreground">
          Add photos or scans of certificates, marksheets or ID proof, or PDFs. They become one PDF under the limit the form states, in the order you add them.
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
              setResult(null);
            }}
          />
        </div>
        <Button variant="outline" onClick={() => inputRef.current?.click()} disabled={running}>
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

      {files.length > 0 && (
        <ol className="space-y-1">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-md border border-hairline bg-background px-3 py-1.5">
              <span className="min-w-0 truncate">
                <span className="mr-2 font-mono text-xs text-muted-foreground">{i + 1}</span>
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
        // Outline: the kit's own ZIP stays the one orange button on this screen.
        <Button variant="outline" onClick={make} disabled={running || !limitKb}>
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileStack className="h-4 w-4" strokeWidth={1.75} />}
          {running ? "Making the PDF…" : "Make the PDF"}
        </Button>
      )}

      {error && <p className="border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-destructive">{error}</p>}

      {result && (
        <div className="space-y-2" aria-live="polite">
          {result.blob && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="spec normal-case tracking-[0.04em]">
                {result.pages} {result.pages === 1 ? "page" : "pages"} · {formatKb(result.blob.size)}
              </p>
              <Button variant="cta" onClick={() => downloadBlob(result.blob!, "documents.pdf", TOOL)}>
                <Download className="h-4 w-4" strokeWidth={1.75} /> Download the PDF
              </Button>
            </div>
          )}
          {result.problem && (
            <p className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              {result.problem}
            </p>
          )}
          {result.skipped.length > 0 && (
            <p className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              Left out because they couldn&apos;t be read: {result.skipped.join(", ")}
            </p>
          )}
          {result.blob && (result.flattened || result.qualityReduced) && (
            <p className="text-muted-foreground">
              {result.flattened
                ? "To fit, each page was saved as a picture, so its text can't be selected. Open the PDF and check every page is easy to read."
                : "Quality had to drop a lot on some pages to fit. Open the PDF and check every page is still clear."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
