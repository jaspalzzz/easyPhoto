"use client";

/**
 * The bulk view: one job applied to many images (docs/feature-batch-2026-12.md).
 * Opens only after files are picked (two or more on /tools/resize-kb/, any
 * number on /convert/), so nothing here is in the static HTML (CLAUDE.md §2),
 * and it is loaded on demand (first-load JS +0).
 */

import * as React from "react";
import { AlertCircle, CheckCircle2, Download, Loader2, Plus, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  BULK_LIMITS,
  BULK_PROBLEMS,
  DEFAULT_BULK_SETTINGS,
  DPI_CHOICES,
  FORMAT_LABEL,
  cutsPortraits,
  summarize,
  supportsDpi,
  supportsMinKb,
  validateBulkSettings,
  type BulkFit,
  type BulkFormat,
  type BulkItemResult,
  type BulkSettings,
  type PhysicalUnit,
} from "@/lib/bulk";
import {
  buildPdf,
  processFiles,
  stopAfterFailuresInARow,
  oneAtATime,
  zipResults,
  type ImagePrepare,
  type PdfResult,
} from "@/lib/bulkProcess";
import { CutoutDownloadNote } from "@/components/tool/CutoutProgress";
import { touchedSince } from "@/components/tool/useShowOnce";
import { GENERAL_BULK_PRESETS, examBulkPresets, type BulkPreset } from "@/lib/bulkPresets";
import { listedPortalSpecs, specProvenance } from "@/lib/specRegistry";
import { downloadBlob } from "@/lib/download";
import { preloadFaceFinder } from "@/lib/headBox";
import { rememberLastSize } from "@/lib/lastSize";
import { deviceClass, track } from "@/lib/analytics";
import { formatKb } from "@/lib/utils";
import { CONNECTION_LOST, isConnectionError } from "@/lib/loadError";
import { isLostDownload } from "@/lib/cutoutDownload";
import { BACKGROUND_LOST, BACKGROUND_NOT_WORKING, ZIP_NOT_LOADED, ZIP_NOT_MADE } from "@/lib/manyFilesWords";
import { outOfDate } from "@/lib/toolWords";
import { plainDigits, readKb } from "@/lib/readNumber";
import { ConnectionNote } from "@/components/site/ConnectionNote";
import { BulkSummaryLine, PhotoTiles, cropNote, describeBulk } from "./BulkSimple";
import { MoreOptions, ResultSpace, SizeQuestion } from "./ResizeKbSimple";

/** Analytics name when the page doesn't give one (the resizer, where bulk began). */
const DEFAULT_TOOL = "resize-kb-bulk";

const INPUT = "h-10 w-full rounded-md border border-hairline-strong bg-background px-3 font-mono text-[14px]";
const SELECT = "h-10 w-full rounded-md border border-hairline-strong bg-background px-3 text-[14px]";
const LABEL = "eyebrow mb-1 block";

/** One-tap sizes in the simple layout. A PDF holds every photo, so it needs more. */
const FILE_SIZES_KB = [20, 50, 100, 200] as const;
const PDF_SIZES_KB = [100, 200, 500, 1000] as const;

type SizeMode = "original" | "pixels" | "physical";
type OutputChoice = BulkFormat | "pdf";

/** The form as typed: strings, so a half-typed number never jumps. */
interface Form {
  sizeMode: SizeMode;
  width: string;
  height: string;
  unit: PhysicalUnit;
  frameDpi: string;
  fit: BulkFit;
  output: OutputChoice;
  maxKb: string;
  minKb: string;
  /** The minimum came from a range typed as the size ("20-50"): it goes when the size does. */
  range: { min: string; max: number } | null;
  dpi: string;
  numbered: boolean;
  base: string;
}

const EMPTY_FORM: Form = {
  sizeMode: "original",
  width: "",
  height: "",
  unit: "cm",
  frameDpi: "200",
  fit: "crop",
  output: "jpeg",
  maxKb: "",
  minKb: "",
  range: null,
  dpi: "",
  numbered: false,
  base: "photo",
};

const num = (text: string): number => (text.trim() === "" ? NaN : Number(plainDigits(text)));
const optional = (text: string): number | null => (text.trim() === "" ? null : num(text));

/** To compare settings. A box that can't be read is NaN, which JSON writes as null: an empty box. */
const asText = (settings: BulkSettings): string =>
  JSON.stringify(settings, (_, value: unknown) => (Number.isNaN(value) ? "unreadable" : value));

/** The form with its sizes read as the visitor meant them, as for one photo: "2 MB", "20-50", "५०". */
function readSize(typedForm: Form): Form {
  const least = readKb(typedForm.minKb);
  // A range is no minimum: left as typed, and named as the problem.
  const form = least && least.minKb === undefined ? { ...typedForm, minKb: String(least.kb) } : typedForm;
  const typed = readKb(form.maxKb);
  // Not a size: left as typed, and named as the problem.
  if (!typed && form.maxKb.trim()) return form;
  const maxKb = typed ? String(typed.kb) : "";
  if (typed?.minKb !== undefined && form.output === "jpeg") {
    const min = String(typed.minKb);
    return { ...form, maxKb, minKb: min, range: { min, max: typed.kb } };
  }
  if (!form.range || form.range.max === typed?.kb) return { ...form, maxKb };
  // Another size than the range's: nobody who typed 20-50 and then taps 20 KB wants at least 20.
  return { ...form, maxKb, minKb: form.minKb === form.range.min ? "" : form.minKb, range: null };
}

function formToSettings(typed: Form): BulkSettings {
  const form = readSize(typed);
  const fit = form.fit;
  const frame: BulkSettings["frame"] =
    form.sizeMode === "pixels"
      ? { kind: "pixels", width: num(form.width), height: num(form.height), fit }
      : form.sizeMode === "physical"
        ? { kind: "physical", width: num(form.width), height: num(form.height), unit: form.unit, dpi: num(form.frameDpi), fit }
        : { kind: "original" };
  const pdf = form.output === "pdf";
  return {
    frame,
    format: form.output === "pdf" ? "jpeg" : form.output,
    output: pdf ? "pdf" : "files",
    maxKb: optional(form.maxKb),
    minKb: optional(form.minKb),
    dpi: optional(form.dpi),
    naming: form.numbered ? { kind: "numbered", base: form.base } : { kind: "original" },
  };
}

function settingsToForm(settings: BulkSettings, current: Form): Form {
  const f = settings.frame;
  return {
    ...current,
    sizeMode: f.kind,
    width: f.kind === "original" ? "" : String(f.width),
    height: f.kind === "original" ? "" : String(f.height),
    unit: f.kind === "physical" ? f.unit : current.unit,
    frameDpi: f.kind === "physical" ? String(f.dpi) : current.frameDpi,
    fit: f.kind === "original" ? current.fit : f.fit,
    output: settings.output === "pdf" ? "pdf" : settings.format,
    maxKb: settings.maxKb === null ? "" : String(settings.maxKb),
    minKb: settings.minKb === null ? "" : String(settings.minKb),
    range: null,
    dpi: settings.dpi === null ? "" : String(settings.dpi),
  };
}

/** PNG and WebP can hold see-through areas; JPG and PDF pages turn them white. */
function mayBeTransparent(file: File): boolean {
  return /^image\/(png|webp)$/i.test(file.type) || /\.(png|webp)$/i.test(file.name);
}

function isImage(file: File): boolean {
  return file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name);
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function revokeThumbs(results: readonly BulkItemResult[]) {
  for (const r of results) if (r.thumbUrl) URL.revokeObjectURL(r.thumbUrl);
}

interface BulkToolProps {
  files: File[];
  onExit: () => void;
  /** Analytics name for this page's bulk view. */
  tool?: string;
  /** Show "Save as" before "Size", for a page whose job is changing the format. */
  formatFirst?: boolean;
  /**
   * Remove each image's background first (/tools/background-removal/ only:
   * the cut-out model needs that page's cross-origin isolation).
   */
  removeBackground?: boolean;
  /**
   * /tools/resize-kb/: the photos, one question and the download together,
   * every other setting under More options, like the single-photo screen.
   */
  simple?: boolean;
  /**
   * When the files were chosen (performance.now()). See touchedSince. Given, the next step
   * and then the result are brought onto the screen.
   */
  pickedAt?: number;
  /** Settings to start from instead of the defaults. */
  initialSettings?: Partial<BulkSettings>;
}

/** One photo's cut-out gets this long before it counts as failed (same as the single-photo tool). */
const CUTOUT_TIMEOUT_MS = 120_000;
/** After this many cut-outs fail in a row, the run stops: the model isn't working here. */
const CUTOUT_FAILURES_TO_STOP = 3;
/** Background removal is slow on a phone: suggest a computer above this many photos. */
const PHONE_SOFT_CAP_CUTOUT = 20;
/** Longest wait for a timed-out cut-out to finish before the next photo starts. */
const CUTOUT_SETTLE_CAP_MS = 60_000;
/** Photos are scaled to this long side before the cut-out (memory and time on weak devices). */
const CUTOUT_MAX_EDGE = 2000;
const WARMUP_EDGE = 64;

/**
 * Load the cut-out model and run it once on a tiny image, so the download is
 * not counted against the first photo's time. Throws if the model can't run.
 */
async function loadBackgroundRemover(): Promise<ImagePrepare> {
  const { removeBgSmart } = await import("@/lib/segmentation");
  const probe = document.createElement("canvas");
  probe.width = probe.height = WARMUP_EDGE;
  const ctx = probe.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, WARMUP_EDGE, WARMUP_EDGE);
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    probe.toBlob((b) => (b ? resolve(b) : reject(new Error("warm-up image failed"))), "image/png"),
  );
  // Has its own limits: a slow download goes on for as long as data comes in.
  const warmed = await removeBgSmart(probe, blob, { width: WARMUP_EDGE, height: WARMUP_EDGE });
  warmed.width = 0;
  return oneAtATime(removeBgSmart, CUTOUT_TIMEOUT_MS, CUTOUT_SETTLE_CAP_MS);
}

/** Why no background can be removed now, and what to do about it. */
const noRemover = (error: unknown) => (isLostDownload(error) ? BACKGROUND_LOST : BACKGROUND_NOT_WORKING);

/** Ends the wait on Stop. The work itself goes on: a download is then there for the next try. */
function untilStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  const stopped = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  return Promise.race([work, stopped]);
}

export function BulkTool({
  files: initialFiles,
  onExit,
  tool = DEFAULT_TOOL,
  formatFirst = false,
  removeBackground = false,
  simple = false,
  pickedAt = 0,
  initialSettings,
}: BulkToolProps) {
  const TOOL = tool;
  const [files, setFiles] = React.useState<File[]>(initialFiles);
  const [form, setForm] = React.useState<Form>(() =>
    initialSettings ? settingsToForm({ ...DEFAULT_BULK_SETTINGS, ...initialSettings }, EMPTY_FORM) : EMPTY_FORM,
  );
  const [presetId, setPresetId] = React.useState("custom");
  const [running, setRunning] = React.useState(false);
  const [progress, setProgress] = React.useState({ done: 0, total: 0 });
  const [results, setResults] = React.useState<BulkItemResult[]>([]);
  const [pdf, setPdf] = React.useState<PdfResult | null>(null);
  /** The settings of the last run: what the results on screen may claim. */
  const [madeWith, setMadeWith] = React.useState<BulkSettings | null>(null);
  const [zipping, setZipping] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const addRef = React.useRef<HTMLInputElement>(null);

  const presets = React.useMemo<BulkPreset[]>(() => [...GENERAL_BULK_PRESETS, ...examBulkPresets(listedPortalSpecs())], []);
  const preset = presets.find((p) => p.id === presetId);
  const typedSettings = React.useMemo(() => formToSettings(form), [form]);
  const problems = React.useMemo(() => validateBulkSettings(typedSettings), [typedSettings]);
  // Each photo is cut round its head (not beside the cut-out model, see lib/bulkProcess). What
  // finds it loads while the rest of the options are filled in.
  const findsHeads = !removeBackground && cutsPortraits(typedSettings);
  React.useEffect(() => {
    if (findsHeads) void preloadFaceFinder();
  }, [findsHeads]);
  const [showProblems, setShowProblems] = React.useState(false);
  // The latest results, for revoking their previews on unmount.
  const resultsRef = React.useRef(results);
  resultsRef.current = results;
  const summary = summarize(results);
  const hasOutput = results.length > 0 || pdf !== null;
  // Something else is asked for than the files were made with. They can't be downloaded under
  // it (20 in the box, 50 KB files in the ZIP; PNG chosen, a JPG saved, 30 Dec 2026), and come
  // back with their own settings. In the simple layout only a size does that: see `update`.
  const stale =
    hasOutput && !running && !!madeWith &&
    (simple
      ? typedSettings.maxKb !== madeWith.maxKb || typedSettings.minKb !== madeWith.minKb
      : asText(typedSettings) !== asText(madeWith));
  // No photo could be opened because a part of the tool didn't load: said once, not under each.
  const allLost = !running && results.length > 0 && results.every((r) => r.problem === CONNECTION_LOST);

  React.useEffect(() => {
    track({ name: "tool_view", tool: TOOL });
    return () => {
      abortRef.current?.abort();
      revokeThumbs(resultsRef.current);
    };
  }, [TOOL]);

  // Safari can read WebP but not save it: say so on the option up front
  // instead of failing every file after a run.
  const [webpSavable, setWebpSavable] = React.useState(true);
  React.useEffect(() => {
    const probe = document.createElement("canvas");
    probe.width = probe.height = 1;
    probe.toBlob((b) => setWebpSavable(!!b && b.type === "image/webp"), "image/webp");
  }, []);

  // What is set under More options, named on the closed panel.
  const optionsInUse = [
    form.sizeMode === "pixels" && "pixels",
    form.sizeMode === "physical" && "printed size",
    form.minKb.trim() && "minimum KB",
    form.dpi && "DPI",
    form.numbered && "numbered names",
  ].filter((name): name is string => !!name);
  const inUse = [
    preset && preset.group === "exam" && preset.label,
    form.output !== "jpeg" ? (form.output === "pdf" ? "one PDF" : FORMAT_LABEL[form.output]) : preset?.id === "to-jpg" && "JPG",
    ...optionsInUse,
  ].filter((name): name is string => !!name);
  // The converter shows "Save as" itself and keeps the KB limit in there.
  const converterInUse = typedSettings.maxKb ? [`under ${typedSettings.maxKb} KB`, ...optionsInUse] : optionsInUse;

  const [moreOpen, setMoreOpen] = React.useState(false);
  const workRow = React.useRef<HTMLDivElement>(null);
  const sizeStep = React.useRef<HTMLDivElement>(null);
  /** Files were on screen and something changed that took them away. */
  const [outdated, setOutdated] = React.useState(false);
  /** One more for each error, so the same words come onto the screen again. */
  const [errorCount, setErrorCount] = React.useState(0);
  const wasRunning = React.useRef(false);
  /** A run stopped before it made anything. */
  const [nothingMade, setNothingMade] = React.useState<string | null>(null);
  // Simple layout: the photos just chosen and the sizes come onto the screen together.
  React.useEffect(() => {
    if (simple && !touchedSince(pickedAt)) sizeStep.current?.scrollIntoView({ block: "nearest" });
  }, [simple, pickedAt]);
  // Then the progress, and the verdict with its download, which can be taller.
  React.useEffect(() => {
    if (!simple) return;
    const opening = !wasRunning.current && !running;
    if (!opening || !touchedSince(pickedAt)) workRow.current?.scrollIntoView({ block: "nearest" });
    // The size tapped was switched off during the run, which drops the focus.
    // Only after a run: on opening, Space or Enter would have started one.
    const ended = wasRunning.current && !running;
    wasRunning.current = running;
    if (ended && document.activeElement === document.body) {
      const next = workRow.current?.querySelector("button") ?? sizeStep.current?.querySelector("button");
      next?.focus({ preventScroll: true });
    }
  }, [simple, running, pickedAt]);
  // The converter: the format and its button come onto the screen with the photos, then the
  // download. On a 360 px phone both were below it, with nothing to say what to do next.
  const runRow = React.useRef<HTMLDivElement>(null);
  const readyRow = React.useRef<HTMLDivElement>(null);
  const runStarted = React.useRef(0);
  const follows = !simple && pickedAt > 0;
  React.useEffect(() => {
    if (follows && !touchedSince(pickedAt)) runRow.current?.scrollIntoView({ block: "nearest" });
  }, [follows, pickedAt]);
  React.useEffect(() => {
    if (!follows || running || !runStarted.current) return;
    if (!touchedSince(runStarted.current)) readyRow.current?.scrollIntoView({ block: "nearest" });
    // From the button that ran it, or from a box that was switched off meanwhile.
    const now = document.activeElement;
    if (now === document.body || runRow.current?.contains(now)) {
      (readyRow.current?.querySelector("button") ?? runRow.current?.querySelector("button"))?.focus({ preventScroll: true });
    }
  }, [follows, running]);
  // An error sits by the sizes, also when the button pressed was further down.
  React.useEffect(() => {
    if (simple && error) sizeStep.current?.scrollIntoView({ block: "nearest" });
  }, [simple, error, errorCount]);

  const update = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setPresetId("custom");
    // The simple layout says "In use: pixels" beside a big Download, so files made
    // without them can't stay. Another KB only sets them aside, and in the full form
    // anything does: see `stale`.
    if (simple && Object.keys(patch).some((key) => key !== "maxKb")) dropOutput();
  };

  const choosePreset = (id: string) => {
    setPresetId(id);
    if (simple) dropOutput();
    const chosen = presets.find((p) => p.id === id);
    if (chosen) setForm((f) => settingsToForm(chosen.settings, f));
    else setForm((f) => settingsToForm(DEFAULT_BULK_SETTINGS, f));
  };

  const clearOutput = () => {
    revokeThumbs(resultsRef.current);
    setResults([]);
    setPdf(null);
    setError(null);
    setNothingMade(null);
  };

  /** The files on screen no longer match what is asked for. */
  const dropOutput = () => {
    if (hasOutput) setOutdated(true);
    clearOutput();
  };

  const addFiles = (list: FileList | null) => {
    const more = Array.from(list ?? []).filter(isImage);
    if (more.length) {
      setFiles((f) => [...f, ...more]);
      dropOutput();
    }
  };

  const removeFile = (index: number) => {
    if (files.length <= 1) {
      onExit();
      return;
    }
    setFiles((f) => f.filter((_, i) => i !== index));
    dropOutput();
  };

  /** Run with the settings on screen, or with `sizeKb` in place of the size typed. */
  const run = async (sizeKb?: number) => {
    setShowProblems(true);
    const next = readSize(sizeKb === undefined ? form : { ...form, maxKb: String(sizeKb) });
    const settings = formToSettings(next);
    if (next.maxKb !== form.maxKb) setPresetId("custom");
    setForm(next);
    if (validateBulkSettings(settings).length || files.length === 0) {
      if (simple) setError(null); // The problem list says why instead.
      return;
    }
    if (simple && settings.maxKb === null && inUse.length === 0) {
      clearOutput();
      setErrorCount((n) => n + 1);
      setError("Type a size in KB, or tap one of the sizes above. For no size limit, choose “Convert all to JPG” under More options.");
      return;
    }
    if (simple && settings.maxKb === null && settings.minKb !== null) {
      // This page asks one question, and it hasn't been answered.
      clearOutput();
      setErrorCount((n) => n + 1);
      setError("A minimum needs a target size too. Type one above, or tap one of the sizes.");
      return;
    }
    clearOutput();
    setMadeWith(settings);
    setOutdated(false);
    setRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const started = performance.now();
    runStarted.current = started;
    const device = deviceClass();
    track({ name: "tool_start", tool: TOOL, device });
    let doneSoFar = 0;
    const onProgress = ({ done, total }: { done: number; total: number }) => {
      doneSoFar = done;
      setProgress({ done, total });
    };
    try {
      let prepare: ImagePrepare | undefined;
      if (removeBackground) {
        setProgress({ done: 0, total: files.length });
        let remover: ImagePrepare;
        try {
          remover = await untilStopped(loadBackgroundRemover(), controller.signal);
        } catch (e) {
          if (controller.signal.aborted) return;
          console.error("[bulk] background remover failed to start", e);
          setError(noRemover(e));
          track({ name: "tool_failure", tool: TOOL, device, reason: "model" });
          return;
        }
        prepare = stopAfterFailuresInARow(remover, CUTOUT_FAILURES_TO_STOP, (e) => {
          controller.abort();
          // The photo that just failed is counted by the caller after this.
          const left = Math.max(0, files.length - doneSoFar - 1);
          setError(left > 0
            ? `${noRemover(e)} ${plural(left, "photo wasn't", "photos weren't")} processed.`
            : noRemover(e));
        });
      }
      if (settings.output === "pdf") {
        const made = await buildPdf(files, settings, onProgress, controller.signal, prepare);
        if (!controller.signal.aborted) setPdf(made);
        else setNothingMade("Stopped. No PDF was made.");
        const ok = made.ok && made.skipped.length === 0;
        track(ok
          ? { name: "tool_success", tool: TOOL, device, ms: Math.round(performance.now() - started) }
          : { name: "tool_failure", tool: TOOL, device, reason: made.blob ? "over-cap" : "decode" });
      } else {
        const made = await processFiles(files, settings, (p) => {
          onProgress(p);
          if (p.latest) setResults((r) => [...r, p.latest!]);
        }, controller.signal, prepare, CUTOUT_MAX_EDGE);
        if (made.length === 0 && controller.signal.aborted) setNothingMade("Stopped. No photos were made.");
        const passed = made.filter((r) => r.ok).length;
        track(passed === made.length
          ? { name: "tool_success", tool: TOOL, device, ms: Math.round(performance.now() - started) }
          : { name: "tool_failure", tool: TOOL, device, reason: "some-failed" });
      }
    } catch (e) {
      console.error("[bulk] run failed", e);
      setError(
        isConnectionError(e)
          ? CONNECTION_LOST
          : "Something went wrong while processing. Close other tabs and try again, or try fewer images at a time.",
      );
      track({ name: "tool_failure", tool: TOOL, device, reason: "crash" });
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const runOnEnter = (e: React.KeyboardEvent) => {
    const typing = e.target instanceof HTMLInputElement && e.target.type === "text";
    if (e.key !== "Enter" || !typing || running || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void run();
  };
  const readTypedSize = () => setForm(readSize);

  const downloadZip = async () => {
    setZipping(true);
    try {
      const zip = await zipResults(results);
      downloadBlob(zip, "easyphoto-images.zip", TOOL);
    } catch (e) {
      console.error("[bulk] zip failed", e);
      setError(isConnectionError(e) ? ZIP_NOT_LOADED : ZIP_NOT_MADE);
    } finally {
      setZipping(false);
    }
  };

  // One photo is saved as it is: an upload form doesn't take a ZIP.
  const onlyFile = results.length === 1 && results[0].ok && results[0].blob ? results[0] : null;
  const download = () => {
    if (simple && madeWith?.maxKb) rememberLastSize(madeWith.maxKb);
    if (onlyFile) downloadBlob(onlyFile.blob!, onlyFile.outputName, TOOL);
    else void downloadZip();
  };
  const onlyFileLabel = onlyFile && `Download ${onlyFile.outputName.split(".").pop()!.toUpperCase()}`;

  const minAllowed = supportsMinKb(typedSettings);
  const dpiAllowed = supportsDpi(typedSettings);
  const totalBytes = files.reduce((s, f) => s + f.size, 0);
  const onPhone = deviceClass() !== "desktop";
  const manyOnPhone = files.length > (removeBackground ? PHONE_SOFT_CAP_CUTOUT : BULK_LIMITS.phoneSoftCap) && onPhone;
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const provenance = preset?.spec ? specProvenance(preset.spec) : null;
  // A cut-out is see-through by definition, whatever the files were.
  const showWhiteNote = (form.output === "jpeg" || form.output === "pdf") && (removeBackground || files.some(mayBeTransparent));
  const sizeField = (
    <div>
      <label htmlFor="bulk-size" className={LABEL}>Size</label>
      <select id="bulk-size" className={SELECT} value={form.sizeMode} onChange={(e) => update({ sizeMode: e.target.value as SizeMode })}>
        <option value="original">Keep each image&apos;s size</option>
        <option value="pixels">Exact pixels</option>
        <option value="physical">Printed size (cm or mm)</option>
      </select>
    </div>
  );
  const whiteNote = showWhiteNote && (
    <p id="bulk-white-note" className="mt-1.5 text-xs text-muted-foreground">
      {form.output === "pdf" ? "PDF pages" : "JPG files"} can&apos;t be see-through, so any see-through areas turn white. Pick PNG or WebP{" "}
      {simple && "under More options "}to keep them.
    </p>
  );
  const outputField = (
    <div>
      <label htmlFor="bulk-output" className={LABEL}>Save as</label>
      <select id="bulk-output" className={SELECT} value={form.output} aria-describedby={showWhiteNote ? "bulk-white-note" : undefined} onChange={(e) => {
        const output = e.target.value as OutputChoice;
        // Drop options the new format can't carry, so no error appears for them.
        const jpgFiles = output === "jpeg";
        update({ output, ...(jpgFiles ? {} : { minKb: "", dpi: "" }) });
      }}>
        {(Object.keys(FORMAT_LABEL) as BulkFormat[]).map((f) => (
          <option key={f} value={f} disabled={f === "webp" && !webpSavable}>
            {FORMAT_LABEL[f]} files{f === "webp" && !webpSavable ? " (this browser can't save WebP)" : ""}
          </option>
        ))}
        <option value="pdf">One PDF (every image on its own page)</option>
      </select>
      {!simple && whiteNote}
    </div>
  );

  const presetField = (
    <div>
      <label htmlFor="bulk-preset" className={LABEL}>Quick setting</label>
      <select id="bulk-preset" className={SELECT} value={presetId} onChange={(e) => choosePreset(e.target.value)}>
        <option value="custom">Custom (set below)</option>
        <optgroup label="General">
          {presets.filter((p) => p.group === "general").map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </optgroup>
        {/* Exam presets belong to the resizer, not the format or background pages. */}
        {!formatFirst && !removeBackground && (
          <optgroup label="Exam and ID forms">
            {presets.filter((p) => p.group === "exam").map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </optgroup>
        )}
      </select>
      {provenance && (
        <p className="mt-1.5 text-xs text-muted-foreground">
          Checks size and KB only, not the face, background or ink. Open the files and check them before you upload.{" "}
          {provenance.label}
          {provenance.url && (
            <>
              {" · "}
              <a href={provenance.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                official source
              </a>
            </>
          )}
        </p>
      )}
    </div>
  );
  const frameFields = form.sizeMode !== "original" && (
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label htmlFor="bulk-w" className={LABEL}>Width {form.sizeMode === "pixels" ? "(px)" : `(${form.unit})`}</label>
          <input id="bulk-w" inputMode="decimal" className={INPUT} value={form.width} onChange={(e) => update({ width: e.target.value })} />
        </div>
        <span className="pb-2.5 text-muted-foreground" aria-hidden="true">×</span>
        <div className="flex-1">
          <label htmlFor="bulk-h" className={LABEL}>Height {form.sizeMode === "pixels" ? "(px)" : `(${form.unit})`}</label>
          <input id="bulk-h" inputMode="decimal" className={INPUT} value={form.height} onChange={(e) => update({ height: e.target.value })} />
        </div>
      </div>
      {form.sizeMode === "physical" && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="bulk-unit" className={LABEL}>Unit</label>
            <select id="bulk-unit" className={SELECT} value={form.unit} onChange={(e) => update({ unit: e.target.value as PhysicalUnit })}>
              <option value="cm">cm</option>
              <option value="mm">mm</option>
            </select>
          </div>
          <div>
            <label htmlFor="bulk-frame-dpi" className={LABEL}>At DPI</label>
            <input id="bulk-frame-dpi" inputMode="numeric" className={INPUT} value={form.frameDpi} onChange={(e) => update({ frameDpi: e.target.value })} />
          </div>
        </div>
      )}
      <div className="sm:col-span-2">
        <span className={LABEL} id="bulk-fit-label">If an image is a different shape</span>
        <div role="radiogroup" aria-labelledby="bulk-fit-label" className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="bulk-fit" checked={form.fit === "crop"} onChange={() => update({ fit: "crop" })} />
            Crop to fill (trims the edges)
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="bulk-fit" checked={form.fit === "pad"} onChange={() => update({ fit: "pad" })} />
            Fit inside (adds {form.output === "png" || form.output === "webp" ? "transparent" : "white"} edges)
          </label>
        </div>
      </div>
    </div>
  );
  const minField = minAllowed && (
    <div>
      <label htmlFor="bulk-min" className={LABEL}>Each at least (KB)</label>
      <input id="bulk-min" inputMode="numeric" placeholder="Optional" className={INPUT} value={form.minKb} onChange={(e) => update({ minKb: e.target.value })} onBlur={readTypedSize} />
    </div>
  );
  const dpiField = dpiAllowed && (
    <div>
      <label htmlFor="bulk-dpi" className={LABEL}>DPI in the file</label>
      <select id="bulk-dpi" className={SELECT} value={form.dpi} onChange={(e) => update({ dpi: e.target.value })}>
        <option value="">Leave as is</option>
        {DPI_CHOICES.map((d) => (
          <option key={d} value={String(d)}>{d}</option>
        ))}
        {form.dpi && !DPI_CHOICES.some((d) => String(d) === form.dpi) && <option value={form.dpi}>{form.dpi}</option>}
      </select>
    </div>
  );
  const namesFields = form.output !== "pdf" && (
    <div className="grid gap-5 sm:grid-cols-2">
      <div>
        <label htmlFor="bulk-names" className={LABEL}>File names</label>
        <select id="bulk-names" className={SELECT} value={form.numbered ? "numbered" : "original"} onChange={(e) => update({ numbered: e.target.value === "numbered" })}>
          <option value="original">Keep the original names</option>
          <option value="numbered">Number them</option>
        </select>
      </div>
      {form.numbered && (
        <div>
          <label htmlFor="bulk-base" className={LABEL}>Name before the number</label>
          <input id="bulk-base" className={INPUT} value={form.base} onChange={(e) => update({ base: e.target.value })} />
        </div>
      )}
    </div>
  );
  const problemList = showProblems && problems.length > 0 && (
    <ul className="space-y-1 border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive" aria-live="polite">
      {problems.map((p) => <li key={p}>{p}</li>)}
    </ul>
  );
  const liveStatus = (
    <p className="sr-only" aria-live="polite">
      {running
        ? `${progress.done} of ${progress.total} done`
        : stale || allLost
          ? ""
        : results.length > 0
          ? simple
            ? describeBulk(summary, files.length, madeWith?.maxKb ?? null, madeWith?.minKb ?? null).text
            : `Finished: ${summary.passed} of ${summary.total} ready`
          : pdf?.blob
            ? "Finished: the PDF is ready"
            : ""}
    </p>
  );
  const runningNote = running && (
    <div className="space-y-1 text-sm text-muted-foreground">
      <p className="flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> {progress.done} of {progress.total} done. Everything stays on this device.
      </p>
      {removeBackground && <CutoutDownloadNote />}
    </div>
  );
  const connectionNote = <ConnectionNote onAgain={() => void run()} />;
  const errorNote = error === CONNECTION_LOST ? connectionNote : error && (
    <p role="alert" className="flex items-start gap-2 border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} /> {error}
    </p>
  );
  const pdfProblem = pdf?.problem === CONNECTION_LOST ? connectionNote : pdf && !pdf.blob && pdf.problem && (
    <p className="flex items-start gap-2 border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive" role="status">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
      <span>
        {pdf.problem}
        {pdf.skipped.length > 0 && ` (${pdf.skipped.join(", ")})`}
      </span>
    </p>
  );
  const cropped = results.filter((r) => r.ok && r.cropped).length;
  // In the place of Download, which can be all that is on the screen while a setting changes.
  const makeAgain = stale && !simple && (
    <div className="space-y-3">
      <p role="status" className="text-sm text-amber-900 dark:text-amber-200">
        {outOfDate("setting", pdf ? 1 : files.length)}
      </p>
      {problems.length === 0 && (
        <Button variant="cta" className="h-auto min-h-10 max-w-full whitespace-normal" onClick={() => void run()}>
          Make {pdf || files.length === 1 ? "it" : "them"} again
        </Button>
      )}
    </div>
  );
  const pdfResult = pdf && pdf.blob && (
    <div className="space-y-3 rounded-md border border-hairline p-4">
      <p className={`flex items-center gap-2 text-sm ${pdf.ok ? "text-foreground" : "text-amber-900 dark:text-amber-200"}`}>
        {pdf.ok ? <CheckCircle2 className="h-4 w-4 text-brand" strokeWidth={1.75} /> : <AlertCircle className="h-4 w-4" strokeWidth={1.75} />}
        {pdf.pages} pages · {formatKb(pdf.blob.size)}
        {pdf.problem && <span> · {pdf.problem}</span>}
      </p>
      {pdf.qualityReduced && (
        <p className="text-sm text-amber-900 dark:text-amber-200">
          Quality had to drop a lot on some pages to fit. Open the PDF and check every page is still clear.
        </p>
      )}
      {!!pdf.cropped && <p className="text-sm text-amber-900 dark:text-amber-200">{cropNote(pdf.cropped)}</p>}
      {pdf.skipped.length > 0 && (
        <p className="text-sm text-amber-900 dark:text-amber-200">
          Left out because they couldn&apos;t be read: {pdf.skipped.join(", ")}
        </p>
      )}
      {pdf.prepareFailed.length > 0 && (
        <p className="text-sm text-amber-900 dark:text-amber-200">
          Left out because the background couldn&apos;t be removed: {pdf.prepareFailed.join(", ")}
        </p>
      )}
      {makeAgain || (
        <Button variant="cta" onClick={() => downloadBlob(pdf.blob!, "easyphoto-images.pdf", TOOL)}>
          <Download className="h-4 w-4" strokeWidth={1.75} /> Download the PDF
        </Button>
      )}
    </div>
  );
  const resultList = (
    <ul className="divide-y divide-hairline rounded-md border border-hairline">
      {results.map((r) => (
        <li key={r.index} className="flex items-center gap-3 p-3">
          {/* Large enough to see whether a head was cut. */}
          <div className={`checkerboard flex ${r.cropped ? "h-24 w-24" : "h-12 w-12"} shrink-0 items-center justify-center overflow-hidden rounded border border-hairline`}>
            {r.thumbUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.thumbUrl} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{r.outputName}</p>
            <p className="spec normal-case tracking-[0.04em]">
              {r.blob ? `${r.width}×${r.height}px · ${formatKb(r.bytes)}${r.cropped ? " · edges cut" : ""}` : r.sourceName}
            </p>
            {r.problem && <p className="mt-0.5 text-sm text-amber-900 dark:text-amber-200">{r.problem}</p>}
            {r.shrunkFrom && (
              <p className="mt-0.5 text-sm text-amber-900 dark:text-amber-200">
                {removeBackground ? BULK_PROBLEMS.shrunkForCutout(r.shrunkFrom, CUTOUT_MAX_EDGE) : BULK_PROBLEMS.shrunk(r.shrunkFrom, onPhone)}
              </p>
            )}
            {r.ok && r.qualityReduced && (
              <p className="mt-0.5 text-sm text-amber-900 dark:text-amber-200">
                Quality had to drop a lot to fit. Open it and check it&apos;s still clear.
              </p>
            )}
          </div>
          {r.ok ? (
            <span className="flex shrink-0 items-center">
              <CheckCircle2 className="h-4 w-4 text-brand" strokeWidth={1.75} aria-hidden="true" />
              <span className="sr-only">Ready</span>
            </span>
          ) : (
            <span className="flex shrink-0 items-center">
              <AlertCircle className="h-4 w-4 text-amber-600" strokeWidth={1.75} aria-hidden="true" />
              <span className="sr-only">Needs a look, not in the ZIP</span>
            </span>
          )}
          {r.blob && (
            // Its space stays, so nothing moves under a finger while a setting changes.
            <Button variant="ghost" size="icon" className={stale ? "invisible" : undefined} onClick={() => downloadBlob(r.blob!, r.outputName, TOOL)} aria-label={`Download ${r.outputName}`}>
              <Download className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
  const fileList = (
    <details className="rounded-md border border-hairline">
      <summary className="cursor-pointer px-3 py-2 text-sm">See the {plural(files.length, "file", "files")}</summary>
      <ul className="max-h-64 divide-y divide-hairline overflow-y-auto border-t border-hairline">
        {files.map((f, i) => (
          <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
            <span className="min-w-0 truncate">{f.name}</span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="spec normal-case">{formatKb(f.size)}</span>
              <Button variant="ghost" size="icon" className="h-7 w-7" disabled={running} onClick={() => removeFile(i)} aria-label={`Remove ${f.name}`}>
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );

  // What's loaded.
  const header = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="spec normal-case tracking-[0.04em]">
          {plural(files.length, simple ? "photo" : "image", simple ? "photos" : "images")} · {formatKb(totalBytes)}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => addRef.current?.click()} disabled={running}>
            <Plus className="h-4 w-4" strokeWidth={1.75} /> Add more
          </Button>
          <Button variant="ghost" size="sm" onClick={onExit} disabled={running}>
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} /> Start over
          </Button>
          <input
            ref={addRef}
            type="file"
            multiple
            accept="image/*,.heic,.heif"
            aria-label="Add more images"
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {manyOnPhone && (
        <p className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          That&apos;s a lot of photos for a phone. A computer is faster. Keep this tab open until it finishes.
        </p>
      )}
    </>
  );
  const progressBar = (
    <div
      role="progressbar"
      aria-label="Processing images"
      aria-valuemin={0}
      aria-valuemax={progress.total}
      aria-valuenow={progress.done}
      className="h-2 overflow-hidden rounded-full bg-hairline"
    >
      <div className="h-full bg-brand transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  );

  if (simple) {
    const pdfOut = form.output === "pdf";
    const reduced = results.filter((r) => r.ok && r.qualityReduced).length;
    const shrunk = results.filter((r) => r.ok && r.shrunkFrom).length;
    const runButton = (
      <Button
        type="button"
        variant="outline"
        className="h-auto min-h-10 max-w-full whitespace-normal"
        onClick={() => void run()}
        disabled={running || (showProblems && problems.length > 0)}
      >
        {pdfOut ? "Make the PDF" : inUse.length > 0 ? `Make ${plural(files.length, "photo", "photos")}` : "Compress to size"}
      </Button>
    );
    const staleNote = (
      <div className="space-y-3">
        <p role="status">{outOfDate("size", pdfOut ? 1 : files.length)}</p>
        {problems.length === 0 && typedSettings.maxKb !== null && (
          <Button variant="cta" size="lg" className="w-full" onClick={() => void run()}>
            Make {pdfOut || files.length === 1 ? "it" : "them"} {typedSettings.maxKb} KB
          </Button>
        )}
      </div>
    );
    return (
      <div className="space-y-4">
        {header}
        <div className="space-y-4 sm:grid sm:grid-cols-2 sm:gap-6 sm:space-y-0">
          <div className="space-y-3">
            <PhotoTiles files={files} />
            {fileList}
          </div>
          <div className="min-w-0 space-y-4">
            <div ref={sizeStep} className="scroll-mb-40 space-y-3">
              <SizeQuestion
                question={pdfOut ? "What size do you need for the PDF?" : files.length === 1 ? undefined : "What size do you need for each photo?"}
                sizes={pdfOut ? PDF_SIZES_KB : FILE_SIZES_KB}
                chosen={(stale ? typedSettings : running || hasOutput ? madeWith : null)?.maxKb ?? undefined}
                disabled={running}
                onPick={(kb) => void run(kb)}
              />
              <div>
                <label htmlFor="bulk-max" className={LABEL}>Target size (KB)</label>
                <div className="flex flex-wrap gap-3">
                  <input
                    id="bulk-max"
                    inputMode="numeric"
                    placeholder={inUse.length > 0 ? "No limit" : ""}
                    className={`${INPUT} min-w-[5.5rem] flex-1`}
                    value={form.maxKb}
                    disabled={running}
                    onChange={(e) => update({ maxKb: e.target.value })}
                    onKeyDown={runOnEnter}
                    onBlur={readTypedSize}
                  />
                  {runButton}
                </div>
              </div>
              {/* Not inside More options: it changes the photo whether that is opened or not. */}
              {whiteNote}
              {problemList}
              {errorNote}
            </div>
            {liveStatus}
            {/* One height for the wait and the result, so neither moves the page. */}
            <ResultSpace
              filled={running || (hasOutput && !stale)}
              hold={!error}
              note={nothingMade ?? (stale ? staleNote : outdated ? "You changed something, so the earlier files are gone. Tap a size to make new ones." : null)}
              className="min-h-[9rem] scroll-mb-40 scroll-mt-20 space-y-3"
              spaceRef={workRow}
            >
                {running && (
                  <>
                    {runningNote}
                    {progressBar}
                    <Button variant="outline" className="w-full" onClick={() => abortRef.current?.abort()}>
                      <X className="h-4 w-4" strokeWidth={1.75} /> Stop
                    </Button>
                  </>
                )}
                {pdfProblem}
                {pdfResult}
                {allLost && connectionNote}
                {!running && results.length > 0 && !allLost && (
                  <>
                    <BulkSummaryLine
                      summary={summary}
                      chosen={files.length}
                      reduced={reduced}
                      shrunk={shrunk}
                      cropped={cropped}
                      maxKb={madeWith?.maxKb ?? null}
                      minKb={madeWith?.minKb ?? null}
                    />
                    {summary.passed > 0 && (
                      <Button variant="cta" size="lg" className="w-full" onClick={download} disabled={zipping}>
                        {zipping ? <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} /> : <Download className="h-5 w-5" strokeWidth={1.75} />}
                        {onlyFileLabel ?? `Download ${summary.passed < files.length ? summary.passed : "all"} as ZIP`}
                      </Button>
                    )}
                  </>
                )}
            </ResultSpace>
          </div>
        </div>
        <MoreOptions
          open={moreOpen}
          onToggle={() => setMoreOpen((open) => !open)}
          inUse={inUse}
          contents="Exam forms, one PDF, PNG, WebP, pixels, cm, minimum KB, DPI, file names"
        >
          <fieldset disabled={running} className="space-y-5" onBlur={() => setShowProblems(true)} onKeyDown={runOnEnter}>
            <legend className="sr-only">More options for every photo</legend>
            {presetField}
            <div className="grid gap-5 sm:grid-cols-2">{sizeField}{outputField}</div>
            {frameFields}
            <div className="grid gap-5 sm:grid-cols-2">{minField}{dpiField}</div>
            {namesFields}
          </fieldset>
          {/* Already read out from beside the sizes. */}
          <div aria-hidden="true">{problemList}</div>
          {/* The first one is off the screen by the time these are filled in. */}
          {runButton}
        </MoreOptions>
        {results.length > 0 && !stale && !allLost && (
          <div>
            <p className={LABEL}>Your files</p>
            {resultList}
          </div>
        )}
      </div>
    );
  }

  const settingsFields = (
    <fieldset disabled={running} className="space-y-5" onBlur={() => setShowProblems(true)} onKeyDown={runOnEnter}>
      <legend className="sr-only">{formatFirst ? "More options for every image" : "What to do with every image"}</legend>

      {presetField}

      {formatFirst ? sizeField : <div className="grid gap-5 sm:grid-cols-2">{sizeField}{outputField}</div>}

      {frameFields}

      <div className="grid gap-5 sm:grid-cols-3">
        <div>
          <label htmlFor="bulk-max" className={LABEL}>{form.output === "pdf" ? "PDF under (KB)" : "Each under (KB)"}</label>
          <input id="bulk-max" inputMode="numeric" placeholder="No limit" className={INPUT} value={form.maxKb} onChange={(e) => update({ maxKb: e.target.value })} onBlur={readTypedSize} />
        </div>
        {minField}
        {dpiField}
      </div>

      {namesFields}
    </fieldset>
  );

  return (
    <div className="space-y-6">
      {header}

      {removeBackground && !hasOutput && (
        <p className="text-sm text-muted-foreground">
          Each photo takes a few seconds. The first one also downloads the background tool.
        </p>
      )}

      {/* Settings. The converter asks one question first; the rest waits under More options. */}
      {!formatFirst && settingsFields}
      {formatFirst && (
        <fieldset disabled={running} className="sm:max-w-sm">
          <legend className="sr-only">What to do with every image</legend>
          {outputField}
        </fieldset>
      )}

      {problemList}

      {/* Run */}
      <div ref={runRow} className="flex scroll-mb-40 scroll-mt-20 flex-wrap items-center gap-3">
        {!running ? (
          // One orange action per screen: once there's something to download, that's it.
          <Button variant={hasOutput ? "outline" : "cta"} size="lg" onClick={() => void run()} disabled={(showProblems && problems.length > 0) || files.length === 0}>
            {form.output === "pdf" ? `Make one PDF of ${plural(files.length, "image", "images")}` : `Make ${files.length === 1 ? "" : `${files.length} `}${FORMAT_LABEL[form.output]}${files.length === 1 ? "" : "s"}`}
          </Button>
        ) : (
          <Button variant="outline" size="lg" onClick={() => abortRef.current?.abort()}>
            <X className="h-4 w-4" strokeWidth={1.75} /> Stop
          </Button>
        )}
        {running && (
          <div className="min-w-[12rem] flex-1">
            {progressBar}
          </div>
        )}
      </div>
      {liveStatus}
      {runningNote}

      {(errorNote || pdfProblem || pdfResult) && (
        <div ref={results.length > 0 ? undefined : readyRow} className="scroll-mb-40 scroll-mt-20 space-y-6">
          {errorNote}
          {/* PDF run that made no file */}
          {pdfProblem}
          {pdfResult}
        </div>
      )}

      {allLost && <div ref={readyRow}>{connectionNote}</div>}

      {/* Files result */}
      {results.length > 0 && !allLost && (
        <div className="space-y-3">
          <div ref={readyRow} className="scroll-mb-40 scroll-mt-20 space-y-3">
            {cropped > 0 && <p className="text-sm text-amber-900 dark:text-amber-200">{cropNote(cropped)}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {!stale && <p className="text-sm">
                <strong>{summary.passed} of {summary.total}</strong> ready · {formatKb(summary.bytes)} in all
                {summary.failed > 0 && <span className="text-amber-900 dark:text-amber-200"> · {summary.failed} need a look</span>}
              </p>}
              {makeAgain || (!running && summary.passed > 0 && (
                <Button variant="cta" onClick={download} disabled={zipping || summary.passed === 0}>
                  {zipping ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> : <Download className="h-4 w-4" strokeWidth={1.75} />}
                  {onlyFileLabel ?? (summary.failed === 0 ? "Download all as ZIP" : `Download ${plural(summary.passed, "ready file", "ready files")} as ZIP`)}
                </Button>
              ))}
            </div>
          </div>
          {resultList}
        </div>
      )}

      {formatFirst && (
        <MoreOptions
          open={moreOpen}
          onToggle={() => setMoreOpen((open) => !open)}
          inUse={converterInUse}
          contents="Pixels, cm, a KB limit, DPI, file names"
        >
          {settingsFields}
        </MoreOptions>
      )}

      {/* Before a run: the files, removable */}
      {!hasOutput && !running && fileList}
    </div>
  );
}
