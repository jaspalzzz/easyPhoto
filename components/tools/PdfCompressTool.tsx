"use client";

import * as React from "react";
import { FileDown, PenLine, Hash } from "lucide-react";
import { ProcessingState } from "@/components/site/ProcessingState";
import { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";
import { consumeWorkflowPayload, WORKFLOW_PDF_KINDS } from "@/lib/workflowHandoff";
import { Button } from "@/components/ui/button";
import { CardContent, ToolCard } from "@/components/ui/card";
import { compressPdfToTarget, type PdfCompressResult } from "@/lib/pdfCompress";
import { assertPdfDecryptable, PdfEncryptedError, PdfTooLargeError } from "@/lib/pdfToImages";
import { EncryptedPdfNotice } from "./EncryptedPdfNotice";
import { PdfCompressResultPanel } from "./PdfCompressResultPanel";
import { PdfSmallLimitNote } from "./PdfSmallLimitNote";
import { downloadBlob } from "@/lib/download";
import { CONNECTION_LOST, isConnectionError } from "@/lib/loadError";
import { sizeName, smallLimit, type SmallLimit } from "@/lib/pdfSizeLimit";
import { formatKb } from "@/lib/utils";
import { track, deviceClass } from "@/lib/analytics";
import { useNumericField } from "@/components/tool/useNumericField";
import { useShowOnce } from "@/components/tool/useShowOnce";
import { DropFace, dropBox } from "@/components/tool/DropFace";
import { useUrlKbTarget } from "@/components/tool/useUrlKbTarget";

// 1 MB and 2 MB as buttons: a phone's number pad has no letters to type "MB" with.
const TARGETS = [50, 100, 200, 300, 500, 1000, 2000] as const;
const MIN_TARGET_KB = 20;
const MAX_TARGET_KB = 10_000;

const compressedName = (file: File) => `${file.name.replace(/\.[^/.]+$/, "")}-compressed.pdf`;

export function PdfCompressTool({
  defaultKb = 100,
  targetFromUrl = false,
}: {
  defaultKb?: number;
  /** Honour a `?target=<kb>` preset (the retired /compress-pdf-to-*kb/ links used it). */
  targetFromUrl?: boolean;
} = {}) {
  const [file, setFile] = React.useState<File | null>(null);
  const [targetKb, setTargetKb] = React.useState<number>(defaultKb);
  const [busy, setBusy] = React.useState(false);
  const [checking, setChecking] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const [progress, setProgress] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  /** A PDF that couldn't be opened because the connection dropped, for "Try again". */
  const [waiting, setWaiting] = React.useState<File | null>(null);
  const [result, setResult] = React.useState<PdfCompressResult | null>(null);
  const [resultBlob, setResultBlob] = React.useState<Blob | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  // The sizes and the button come onto the screen with the file.
  const [pickedAt, setPickedAt] = React.useState(0);
  const runRow = React.useRef<HTMLDivElement>(null);
  const showRun = useShowOnce(runRow, pickedAt);
  React.useEffect(() => {
    if (file) showRun();
  }, [file, showRun]);
  // Then the progress, which starts below the button.
  const [madeAt, setMadeAt] = React.useState(0);
  const progressRow = React.useRef<HTMLDivElement>(null);
  const showProgress = useShowOnce(progressRow, madeAt);
  React.useEffect(() => {
    if (busy) showProgress();
  }, [busy, showProgress]);
  // Then the finished PDF, from its size line down to Download: that was off the screen at every size,
  // under a yellow button that still looked like the next step (28 Dec 2026).
  const resultRow = React.useRef<HTMLDivElement>(null);
  const showResult = useShowOnce(resultRow, madeAt);
  React.useEffect(() => {
    if (result) showResult();
  }, [result, showResult]);
  // Switching the controls off takes the keyboard's place on the page with it. It goes
  // back to the button, so the next Tab is Download.
  // "Try again" leaves the page while the PDF opens too.
  const errorRow = React.useRef<HTMLDivElement>(null);
  const wasBusy = React.useRef(false);
  const working = busy || checking;
  React.useEffect(() => {
    if (wasBusy.current && !working && document.activeElement === document.body) {
      (runRow.current ?? errorRow.current)?.querySelector("button")?.focus({ preventScroll: true });
    }
    wasBusy.current = working;
  }, [working]);
  const showError = useShowOnce(errorRow, Math.max(pickedAt, madeAt));
  React.useEffect(() => {
    if (error) showError();
  }, [error, showError]);

  React.useEffect(() => {
    track({ name: "tool_view", tool: "pdf-compress" });
  }, []);

  // Only the offered presets are valid targets here.
  const urlKb = useUrlKbTarget(targetFromUrl, TARGETS[0], TARGETS[TARGETS.length - 1]);
  React.useEffect(() => {
    if (urlKb !== null && (TARGETS as readonly number[]).includes(urlKb)) setTargetKb(urlKb);
  }, [urlKb]);

  /** The size typed is under the smallest: asks before a PDF is made from it. */
  const [small, setSmall] = React.useState<SmallLimit | null>(null);
  const smallNote = React.useRef<HTMLDivElement>(null);
  const [askedAt, setAskedAt] = React.useState(0);
  React.useEffect(() => {
    if (askedAt) smallNote.current?.querySelector("button")?.focus();
  }, [askedAt]);

  // A result belongs to the target it was made for. Changing the target clears
  // it, so the status can never claim "Under 50 KB" over a 145 KB file.
  const chooseTarget = (t: number) => {
    setSmall(null);
    if (t === targetKb) return;
    setTargetKb(t);
    setResult(null);
    setResultBlob(null);
    setError(null);
  };

  const kbField = useNumericField(targetKb, chooseTarget, {
    min: MIN_TARGET_KB,
    max: MAX_TARGET_KB,
    kb: true,
    onRead: () => setSmall(typedSmall()),
  });
  const typedSmall = () => smallLimit(kbField.value, MIN_TARGET_KB, MAX_TARGET_KB);

  const answerSmall = (kb: number) => {
    chooseTarget(kb);
    // The question leaves with its buttons: the keyboard goes on to the next step.
    runRow.current?.querySelector("button")?.focus({ preventScroll: true });
  };

  React.useEffect(() => {
    const payload = consumeWorkflowPayload(WORKFLOW_PDF_KINDS);
    if (payload) {
      const f = new File([payload.blob], payload.filename, { type: "application/pdf" });
      void pick(f);
    }
  }, []);

  const pick = async (f: File) => {
    setPickedAt(performance.now());
    setWaiting(null);
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) {
      setError("Please select a valid PDF file.");
      return;
    }
    setChecking(true);
    setError(null);
    setResult(null);
    setResultBlob(null);
    setFile(null);
    try {
      await assertPdfDecryptable(f);
      setFile(f);
    } catch (err) {
      console.error(err);
      if (err instanceof PdfEncryptedError) setError("encrypted");
      else if (isConnectionError(err)) {
        setError(CONNECTION_LOST);
        setWaiting(f);
      }
      else setError("Could not read this PDF. Make sure it is a valid, unencrypted file.");
    } finally {
      setChecking(false);
    }
  };

  const run = async (blackWhite = false) => {
    if (!file) return;
    const unclear = small ?? typedSmall();
    if (unclear) {
      setSmall(unclear);
      setAskedAt(performance.now());
      return;
    }
    // A half-typed size (the button tapped before the field loses focus).
    const wantedKb = Math.max(MIN_TARGET_KB, targetKb);
    if (wantedKb !== targetKb) setTargetKb(wantedKb);
    setBusy(true);
    setMadeAt(performance.now());
    setError(null);
    setResult(null);
    setResultBlob(null);
    track({ name: "tool_start", tool: "pdf-compress", device: deviceClass() });
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    try {
      const res = await compressPdfToTarget(file, wantedKb, setProgress, { blackWhite });
      setResult(res);
      setResultBlob(res.blob);
      track(res.underTarget
        ? {
            name: "tool_success",
            tool: "pdf-compress",
            device: deviceClass(),
            ms: typeof performance !== "undefined" ? Math.round(performance.now() - t0) : undefined,
          }
        : { name: "tool_failure", tool: "pdf-compress", device: deviceClass(), reason: "over-cap" });
    } catch (e) {
      console.error(e);
      if (e instanceof PdfEncryptedError) {
        setError("encrypted");
      } else if (e instanceof PdfTooLargeError) {
        setError(
          `This PDF has ${e.totalPages} pages. To reach ${sizeName(wantedKb)} its pages would have to become pictures, and this tool can do that for up to ${e.maxPages} pages. Choose a larger size, or use a PDF with only the pages the form asks for.`
        );
      } else if (isConnectionError(e)) {
        setError(CONNECTION_LOST);
      } else {
        setError("Couldn't compress this PDF. If it's password-protected, unlock it first; otherwise re-saving it from the original source as a plain PDF usually fixes it.");
      }
      track({ name: "tool_failure", tool: "pdf-compress", device: deviceClass(), reason: isConnectionError(e) ? "load-error" : "compress-error" });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <ToolCard bare={!file && !busy && !checking}>
      <CardContent className="space-y-5 p-6">
        {!file && !busy && !checking && (
          <div
            id="pdf-compress-dropzone"
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files?.[0]) void pick(e.dataTransfer.files[0]);
            }}
            className={dropBox({ over: dragging })}
          >
            <DropFace
              title="Select a PDF to compress, or drop it here"
              hint="Marksheets, certificates and other documents for a form."
            />
            <input
              id="pdf-compress-file-input"
              ref={inputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) void pick(e.target.files[0]);
                e.target.value = "";
              }}
            />
          </div>
        )}

        {error && (
          <div ref={errorRow} role="alert" className="scroll-mb-40 scroll-mt-20">
            {error === "encrypted" ? (
              <EncryptedPdfNotice passwordOnly />
            ) : (
              <p className="border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive">
                {error}
              </p>
            )}
            {waiting && (
              <Button variant="outline" className="mt-3 h-11" onClick={() => void pick(waiting)}>Try again</Button>
            )}
          </div>
        )}

        {checking && <ProcessingState label="Checking PDF…" />}

        {/* Stays while the PDF is compressed: taking it away and putting it back with
            the result threw the text below the tool up and down the screen. */}
        {file && (
          <fieldset disabled={busy} className="min-w-0 space-y-5">
            <div className="flex items-center justify-between border-b border-hairline pb-2.5">
              <h4 className="font-semibold text-sm truncate max-w-xs" title={file.name}>
                {file.name} <span className="text-muted-foreground font-normal">· {formatKb(file.size)}</span>
              </h4>
              <Button variant="ghost" size="sm" onClick={() => { setFile(null); setResult(null); setResultBlob(null); setError(null); }}>Choose another file</Button>
            </div>

            <div>
              <p className="mb-2 text-sm font-semibold">The form&apos;s size limit</p>
              <div className="flex flex-wrap gap-2">
                {TARGETS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => chooseTarget(t)}
                    aria-pressed={targetKb === t}
                    className={`rounded-md border px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-50 ${
                      targetKb === t ? "border-brand bg-brand-soft/40 text-brand" : "border-hairline-strong hover:bg-accent/40"
                    }`}
                  >
                    Under {sizeName(t)}
                  </button>
                ))}
              </div>
              <label className="mt-3 flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Or type a size (KB)</span>
                <input
                  id="pdf-compress-target"
                  type="text"
                  {...kbField}
                  className="h-10 w-24 rounded-md border border-hairline-strong bg-background px-3 font-mono text-[14px] disabled:opacity-50"
                />
              </label>
            </div>

            <div ref={runRow} className="scroll-mb-40 scroll-mt-20">
              <Button id="pdf-compress-run" variant={result ? "outline" : "cta"} className="w-full h-11" onClick={() => run()}>
                <FileDown className="h-4 w-4" /> Compress to {sizeName(targetKb)}
              </Button>
            </div>

            {small && <PdfSmallLimitNote ref={smallNote} small={small} minKb={MIN_TARGET_KB} onChoose={answerSmall} />}

            <p className="text-xs leading-snug text-muted-foreground">
              Typed text stays as text when the size allows. If it doesn&apos;t, the
              pages become pictures and their text can&apos;t be selected.
            </p>
          </fieldset>
        )}

        {/* About as tall as the result that replaces it. */}
        {busy && (
          <div ref={progressRow} className="scroll-mb-6 scroll-mt-20">
            <ProcessingState label={progress ?? "Compressing…"} className="min-h-80" />
          </div>
        )}

        {/* Always present, so screen readers announce what appears in it. */}
        <div role="status" aria-live="polite">
          {result && resultBlob && file && !busy && (
            <div ref={resultRow} className="scroll-mb-40 scroll-mt-20">
              <PdfCompressResultPanel
                result={result}
                originalBytes={file.size}
                targetKb={targetKb}
                onDownload={() => downloadBlob(resultBlob, result.alreadyUnder ? file.name : compressedName(file), "pdf-compress")}
                onBlackWhite={() => run(true)}
              />
            </div>
          )}
        </div>

        {resultBlob && result?.underTarget && (
          <WorkflowNextSteps
            getBlob={async () => {
              if (!resultBlob) throw new Error("No output");
              return resultBlob;
            }}
            filename={file ? compressedName(file) : "compressed.pdf"}
            assetKind="pdf"
            steps={[
              {
                slug: "sign-pdf",
                label: "Sign PDF",
                hint: "Add your signature to the compressed PDF",
                icon: <PenLine className="h-4 w-4" strokeWidth={1.75} />,
              },
              {
                slug: "pdf-page-numbers",
                label: "Add Page Numbers",
                hint: "Number every page of the compressed PDF",
                icon: <Hash className="h-4 w-4" strokeWidth={1.75} />,
              },
            ]}
          />
        )}
      </CardContent>
    </ToolCard>
  );
}
