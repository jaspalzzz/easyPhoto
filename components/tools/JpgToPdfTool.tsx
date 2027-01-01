"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, Download, FileText, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardContent, ToolCard } from "@/components/ui/card";
import { WorkflowNextSteps } from "@/components/site/WorkflowNextSteps";
import { pdfNextSteps } from "@/components/site/pdfNextSteps";
import { useNumericField } from "@/components/tool/useNumericField";
import { useShowOnce } from "@/components/tool/useShowOnce";
import { deviceClass, track } from "@/lib/analytics";
import { downloadBlob } from "@/lib/download";
import { ensureDecodable } from "@/lib/heic";
import { CONNECTION_LOST, isConnectionError } from "@/lib/loadError";
import { NO_READABLE_PICTURE } from "@/lib/manyFilesWords";
import { READABLE_DPI } from "@/lib/pdfCompress";
import type { PhotosPdfResult } from "@/lib/photosToPdf";
import { DropCorners, dropBox } from "@/components/tool/DropFace";
import { readKb } from "@/lib/readNumber";
import { sizeName, smallLimit, type SmallLimit } from "@/lib/pdfSizeLimit";
import { cn, formatKb } from "@/lib/utils";
import { PdfSmallLimitNote } from "./PdfSmallLimitNote";

interface Item {
  id: number;
  file: File;
  url: string;
}

const TOOL = "jpg-to-pdf";
// 1 MB and 2 MB as buttons: a phone's number pad has no letters to type "MB" with.
const LIMITS = [100, 200, 300, 500, 1000, 2000] as const;
const MIN_LIMIT_KB = 20;
const MAX_LIMIT_KB = 100_000;
const NOTICE = "border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200";
const PAGE_BUTTON = "flex h-9 w-9 items-center justify-center rounded-md text-ink hover:bg-accent disabled:opacity-30";

/** Named after the first photo that made it into the PDF. */
const pdfName = (items: readonly Item[], skipped: readonly string[] = []) =>
  `${items.find((i) => !skipped.includes(i.file.name))?.file.name.replace(/\.[^/.]+$/, "") || "photos"}.pdf`;

const isPhoto = (file: File) => file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name);

const chip = (on: boolean) =>
  `min-h-10 rounded-md border px-3 py-1.5 text-sm font-semibold transition-colors ${
    on ? "border-brand bg-brand-soft/40 text-brand" : "border-hairline-strong hover:bg-accent/40"
  }`;

export function JpgToPdfTool() {
  const [items, setItems] = React.useState<Item[]>([]);
  const [notAdded, setNotAdded] = React.useState<string[]>([]);
  /** HEIC photos left out because a part of the tool didn't load. */
  const [lostWhileAdding, setLostWhileAdding] = React.useState<string[]>([]);
  const [limited, setLimited] = React.useState(false);
  const [limitKb, setLimitKb] = React.useState<number>(LIMITS[1]);
  const [blackWhite, setBlackWhite] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const [progress, setProgress] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<PhotosPdfResult | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const addRef = React.useRef<HTMLButtonElement>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const nextId = React.useRef(0);
  const running = progress !== null;

  // The size limit and "Make the PDF" come onto the screen with the photos just
  // added; the button was 1,146 px down a 390 px phone (28 Dec 2026). Then the PDF.
  const [pickedAt, setPickedAt] = React.useState(0);
  const makeRow = React.useRef<HTMLDivElement>(null);
  const showMake = useShowOnce(makeRow, pickedAt);
  const [madeAt, setMadeAt] = React.useState(0);
  const resultRow = React.useRef<HTMLDivElement>(null);
  const showResult = useShowOnce(resultRow, madeAt);
  React.useEffect(() => {
    if (pickedAt && items.length > 0) showMake();
  }, [pickedAt, items, showMake]);
  React.useEffect(() => {
    if (result || error) showResult();
  }, [result, error, showResult]);

  React.useEffect(() => {
    track({ name: "tool_view", tool: TOOL });
  }, []);

  // Revoke every thumbnail and stop any run when the page is left.
  const itemsRef = React.useRef(items);
  itemsRef.current = items;
  React.useEffect(
    () => () => {
      abortRef.current?.abort();
      itemsRef.current.forEach((it) => URL.revokeObjectURL(it.url));
    },
    [],
  );

  // A result belongs to the pages and settings it was made from.
  const clearOutput = () => {
    setResult(null);
    setError(null);
  };

  /** The limit typed is under the smallest: asks before a PDF is made from it. */
  const [small, setSmall] = React.useState<SmallLimit | null>(null);
  const smallNote = React.useRef<HTMLDivElement>(null);
  const [askedAt, setAskedAt] = React.useState(0);
  React.useEffect(() => {
    if (askedAt) smallNote.current?.querySelector("button")?.focus();
  }, [askedAt]);

  const setLimit = (kb: number) => {
    setSmall(null);
    if (kb === limitKb) return;
    setLimitKb(kb);
    clearOutput();
  };
  const limitField = useNumericField(limitKb, setLimit, {
    min: MIN_LIMIT_KB,
    max: MAX_LIMIT_KB,
    kb: true,
    onRead: () => setSmall(typedSmall()),
  });
  const typedSmall = () => smallLimit(limitField.value, MIN_LIMIT_KB, MAX_LIMIT_KB);

  // The box is empty while there is no limit: it showed 200, and the PDF came out at 641 KB
  // (30 Dec 2026). It holds what is typed until that is a number, which sets the limit.
  const [unread, setUnread] = React.useState("");
  const typedFromNone = React.useRef(false);
  const noLimit = () => {
    setLimited(false);
    setUnread("");
    setSmall(null);
    clearOutput();
  };
  const limitBox: Partial<typeof limitField> = limited
    ? {
        onBlur: (e) => {
          if (typedFromNone.current && !e.target.value.trim()) {
            noLimit();
            return;
          }
          typedFromNone.current = false;
          limitField.onBlur(e);
        },
      }
    : {
        value: unread,
        onChange: (e) => {
          setUnread(e.target.value);
          if (!readKb(e.target.value)) return;
          typedFromNone.current = true;
          setLimited(true);
          clearOutput();
          limitField.onChange(e);
        },
        onBlur: () => setUnread(""),
      };

  const answerSmall = (kb: number) => {
    setLimit(kb);
    // The question leaves with its buttons: the keyboard goes on to the next step.
    makeRow.current?.querySelector("button")?.focus({ preventScroll: true });
  };

  const add = async (list: FileList | null) => {
    if (running || adding) return;
    const picked = Array.from(list ?? []);
    const chosenAt = performance.now();
    const failed = picked.filter((f) => !isPhoto(f)).map((f) => f.name);
    const next: Item[] = [];
    const lost: string[] = [];
    setAdding(true);
    setLostWhileAdding([]);
    try {
      for (const f of picked.filter(isPhoto)) {
        try {
          const file = await ensureDecodable(f); // iPhone HEIC → JPEG
          next.push({ id: nextId.current++, file, url: URL.createObjectURL(file) });
        } catch (e) {
          console.error("[jpg-to-pdf] could not open a photo", e);
          (isConnectionError(e) ? lost : failed).push(f.name);
        }
      }
    } finally {
      setAdding(false);
    }
    setNotAdded(failed);
    setLostWhileAdding(lost);
    if (next.length) {
      setItems((prev) => [...prev, ...next]);
      setPickedAt(chosenAt);
      clearOutput();
    }
  };

  const remove = (index: number) => {
    URL.revokeObjectURL(items[index].url);
    setItems((prev) => prev.filter((_, i) => i !== index));
    clearOutput();
    // The removed page's button is gone: keep keyboard focus in the tool.
    addRef.current?.focus();
  };

  const move = (from: number, to: number) => {
    setItems((prev) => {
      const next = [...prev];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
    clearOutput();
  };

  const make = async (inBlackWhite = blackWhite) => {
    if (running || items.length === 0) return;
    const unclear = limited ? small ?? typedSmall() : null;
    if (unclear) {
      setSmall(unclear);
      setAskedAt(performance.now());
      return;
    }
    const maxKb = limited ? Math.max(MIN_LIMIT_KB, limitKb) : null;
    if (maxKb !== null && maxKb !== limitKb) setLimitKb(maxKb);
    const controller = new AbortController();
    abortRef.current = controller;
    setBlackWhite(inBlackWhite);
    clearOutput();
    setProgress("Making the PDF…");
    setMadeAt(performance.now());
    const device = deviceClass();
    const started = performance.now();
    track({ name: "tool_start", tool: TOOL, device });
    // The page being made when Cancel is tapped still reports: that switched the
    // whole tool off again, with nothing running (30 Dec 2026).
    const report = (message: string) => {
      if (abortRef.current === controller) setProgress(message);
    };
    try {
      const { photosToPdf } = await import("@/lib/photosToPdf");
      const made = await photosToPdf(items.map((it) => it.file), { maxKb, blackWhite: inBlackWhite }, report, controller.signal);
      if (controller.signal.aborted) return;
      setResult(made);
      track(made.blob && made.underCap && made.skipped.length === 0
        ? { name: "tool_success", tool: TOOL, device, ms: Math.round(performance.now() - started) }
        : { name: "tool_failure", tool: TOOL, device, reason: !made.blob ? "decode" : made.underCap ? "some-failed" : "over-cap" });
    } catch (e) {
      if (controller.signal.aborted) return;
      console.error("[jpg-to-pdf] failed", e);
      const lost = isConnectionError(e);
      setError(lost ? CONNECTION_LOST : "Something went wrong while making the PDF. Close other tabs and try again, or try fewer photos.");
      track({ name: "tool_failure", tool: TOOL, device, reason: lost ? "load-error" : "crash" });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setProgress(null);
      }
    }
  };

  const cancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setProgress(null);
  };

  const blob = result?.blob ?? null;
  const over = !!blob && !result?.underCap;
  const hardToRead = !!blob && (result?.qualityReduced || (result?.dpi !== undefined && result.dpi < READABLE_DPI));

  return (
    <ToolCard bare={items.length === 0}>
      <CardContent className="space-y-5 p-6">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void add(e.dataTransfer.files);
          }}
          className={items.length ? `flex flex-col items-center gap-3 rounded-lg border border-dashed p-6 text-center transition-colors ${
            dragging ? "border-brand bg-brand-soft/40" : "border-hairline-strong bg-paper"
          }` : cn(dropBox({ over: dragging }), "cursor-default")}
        >
          {!items.length && <DropCorners />}
          <Button ref={addRef} variant={items.length ? "outline" : "cta"} size={items.length ? "default" : "lg"} className={items.length ? undefined : "w-full max-w-[25rem]"} onClick={() => inputRef.current?.click()} disabled={running || adding}>
            {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" strokeWidth={1.75} />}
            {adding ? "Opening photos…" : items.length ? "Add more photos" : "Add your photos"}
          </Button>
          <p className={items.length ? "text-sm text-ink-soft" : "rf-drop-sub"}>JPG, PNG or HEIC. Each photo becomes one A4 page.</p>
          <input
            ref={inputRef}
            type="file"
            accept="image/*,.heic,.heif"
            aria-label="Choose photos"
            multiple
            className="hidden"
            onChange={(e) => {
              void add(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {notAdded.length > 0 && (
          <p className={`text-sm ${NOTICE}`} role="alert">
            Not added, because they aren&apos;t photos this browser can open: {notAdded.join(", ")}
          </p>
        )}

        {lostWhileAdding.length > 0 && (
          <p className={`text-sm ${NOTICE}`} role="alert">{CONNECTION_LOST} Not added: {lostWhileAdding.join(", ")}</p>
        )}

        {items.length > 0 && (
          <>
            <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {items.map((it, i) => (
                <li key={it.id} className="overflow-hidden rounded-md border border-hairline bg-paper">
                  <div className="relative aspect-square">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={it.url} alt={`Page ${i + 1}: ${it.file.name}`} className="h-full w-full object-contain" />
                    <span aria-hidden="true" className="absolute left-1 top-1 rounded-md bg-black/60 px-1.5 font-mono text-xs text-white">
                      {i + 1}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-hairline">
                    <button type="button" className={PAGE_BUTTON} disabled={running || i === 0} onClick={() => move(i, i - 1)} aria-label={`Move page ${i + 1} earlier`}>
                      <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                    <button type="button" className={PAGE_BUTTON} disabled={running} onClick={() => remove(i)} aria-label={`Remove page ${i + 1}`}>
                      <X className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                    <button type="button" className={PAGE_BUTTON} disabled={running || i === items.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move page ${i + 1} later`}>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>
                </li>
              ))}
            </ol>

            <fieldset disabled={running} className="space-y-3">
              <legend className="mb-2 text-sm font-semibold">PDF size limit</legend>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={!limited}
                  className={chip(!limited)}
                  onClick={noLimit}
                >
                  No limit
                </button>
                {LIMITS.map((kb) => (
                  <button
                    key={kb}
                    type="button"
                    aria-pressed={limited && limitKb === kb}
                    className={chip(limited && limitKb === kb)}
                    onClick={() => {
                      typedFromNone.current = false;
                      setLimited(true);
                      setLimitKb(kb);
                      setSmall(null);
                      clearOutput();
                    }}
                  >
                    Under {sizeName(kb)}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Or type your form&apos;s limit (KB)</span>
                <input
                  id="jpg-to-pdf-limit"
                  type="text"
                  {...limitField}
                  {...limitBox}
                  placeholder="e.g. 200"
                  className="h-10 w-28 rounded-md border border-hairline-strong bg-background px-3 font-mono text-[14px]"
                />
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  id="jpg-to-pdf-bw"
                  type="checkbox"
                  className="mt-0.5 h-5 w-5"
                  checked={blackWhite}
                  onChange={(e) => {
                    setBlackWhite(e.target.checked);
                    clearOutput();
                  }}
                />
                <span>
                  Black and white
                  <span className="block text-muted-foreground">
                    Print stays sharp in far fewer KB. Not for pages with a face photo, a pale stamp, a watermark or white print on a coloured band: these can turn black or disappear.
                  </span>
                </span>
              </label>
            </fieldset>

            <div ref={makeRow} className="flex scroll-mb-40 scroll-mt-20 flex-wrap gap-2">
              <Button id="jpg-to-pdf-run" variant={blob && !over ? "outline" : "cta"} className="h-11" onClick={() => make()} aria-disabled={running}>
                {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" strokeWidth={1.75} />}
                {running ? "Making the PDF…" : `Make the PDF (${items.length} ${items.length === 1 ? "page" : "pages"})`}
              </Button>
              {running && <Button variant="ghost" className="h-11" onClick={cancel}>Cancel</Button>}
            </div>
            {limited && small && <PdfSmallLimitNote ref={smallNote} small={small} minKb={MIN_LIMIT_KB} onChoose={answerSmall} />}
          </>
        )}

        {/* Always present, so screen readers announce what appears in it. */}
        <div ref={resultRow} role="status" aria-live="polite" className="scroll-mb-40 scroll-mt-20 space-y-3 text-sm">
          {progress && <p className="text-muted-foreground">{progress}</p>}
          {error && <p className="border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-destructive">{error}</p>}
          {result && !blob && (
            <p className={NOTICE}>{NO_READABLE_PICTURE}</p>
          )}
          {result && blob && (
            <>
              <p className="font-semibold text-ink">
                {result.pages} {result.pages === 1 ? "page" : "pages"}, {formatKb(blob.size)}
                {limited && `: ${over ? "over" : "under"} your ${sizeName(limitKb)} limit`}
              </p>
              {result.skipped.length > 0 && (
                <p className={NOTICE}>Left out because they couldn&apos;t be read: {result.skipped.join(", ")}</p>
              )}
              {over && (
                <p className={NOTICE}>
                  This is the smallest the tool can make it.{" "}
                  {!result.blackWhite ? "Try black and white, or use fewer pages." : "Use fewer pages, or a larger limit if your form has one."}
                </p>
              )}
              {!over && hardToRead && !limited && (
                <p className={NOTICE}>
                  {items.length === 1 ? "This photo is small" : "At least one photo is small"}, so small print may be hard to read. Take a closer or clearer photo if you can.
                </p>
              )}
              {!over && hardToRead && limited && (
                <p className={NOTICE}>Small print may be hard to read. Open the PDF and zoom in before you upload it.
                  {!result.blackWhite && " A larger limit, fewer pages or black and white can help."}
                </p>
              )}
              {result.blackWhite && (
                <p className="text-muted-foreground">
                  Open the PDF and check for black patches, that every stamp, signature and pencil mark is still there,
                  and that print on coloured bands is complete.
                </p>
              )}
              {!over && limited && (
                <p className="text-muted-foreground">If your form also sets a minimum size, check that this file is above it.</p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant={over ? "outline" : "cta"} onClick={() => downloadBlob(blob, pdfName(items, result?.skipped), TOOL)}>
                  <Download className="h-4 w-4" strokeWidth={1.75} /> {over ? "Download anyway" : "Download PDF"}
                </Button>
                {!result.blackWhite && limited && (over || hardToRead) && (
                  <Button variant="outline" onClick={() => make(true)}>Try black and white</Button>
                )}
              </div>
            </>
          )}
        </div>

        {blob && !over && (
          <WorkflowNextSteps getBlob={async () => blob} filename={pdfName(items, result?.skipped)} assetKind="pdf" steps={pdfNextSteps(TOOL)} />
        )}
      </CardContent>
    </ToolCard>
  );
}
