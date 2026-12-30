"use client";

import * as React from "react";
import { useNumericField } from "@/components/tool/useNumericField";
import { useShowOnce } from "@/components/tool/useShowOnce";
import Link from "next/link";
import { Download, RefreshCcw, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  readBlobDensityDpi,
  setBlobDensityDpi,
  type JpegDensity,
} from "@/lib/jpegDensity";
import { downloadBlob } from "@/lib/download";
import { realImageType } from "@/lib/imageType";
import { formatKb } from "@/lib/utils";
import { track } from "@/lib/analytics";
import { DropCorners, dropBox } from "@/components/tool/DropFace";
import { SupportInline } from "@/components/site/SupportInline";

const PRESETS = [
  { dpi: 200, label: "200 DPI", hint: "NSDL PAN scan requirement" },
  { dpi: 300, label: "300 DPI", hint: "Print / photo-studio standard" },
  { dpi: 600, label: "600 DPI", hint: "High-resolution document scan" },
];

/** Room for every form, scanner and printer; outside it a number is a slip of the finger. */
const MIN_DPI = 50;
const MAX_DPI = 1200;

/** Kinds the tool can't tag, by what the file's own bytes say. */
const OTHER_KINDS: Record<string, string> = {
  "image/png": "PNG",
  "image/webp": "WebP",
  "image/gif": "GIF",
  "image/bmp": "BMP",
  "image/avif": "AVIF",
};

interface Loaded {
  file: File;
  isJpeg: boolean;
  /** The real kind of a file that only calls itself .jpg. */
  misnamed: string | null;
  current: JpegDensity | null;
  widthPx: number;
  heightPx: number;
  previewUrl: string;
  /** When it was chosen. See touchedSince. */
  pickedAt: number;
}

/** The message can start below a small screen. Runs once, as it appears. */
const revealNote = (note: HTMLElement | null) => note?.scrollIntoView?.({ block: "nearest" });

const ERROR_NOTE =
  "border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive dark:border-red-300 dark:text-red-300";

/** Why this file can't be tagged as it is, and where to turn it into a JPG. */
function ConvertFirst({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-sm dark:border-amber-800 dark:bg-amber-950/30">
      <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-500" strokeWidth={2} />
      <p className="text-amber-800 dark:text-amber-300">
        {children} Convert it to JPG first with the{" "}
        <Link href="/convert/" className="underline underline-offset-2">
          format converter
        </Link>
        , then come back.
      </p>
    </div>
  );
}

function describeCurrent(d: JpegDensity | null): string {
  if (!d) return "Not specified";
  if (d.units === 0) return "Not specified (aspect-ratio only)";
  if (d.x === d.y) return `${d.x} DPI`;
  return `${d.x} × ${d.y} DPI`;
}

export function DpiConverterTool() {
  const [loaded, setLoaded] = React.useState<Loaded | null>(null);
  const [targetDpi, setTargetDpi] = React.useState(200);
  const dpiField = useNumericField(targetDpi, setTargetDpi, { min: MIN_DPI, max: MAX_DPI });
  const [dragging, setDragging] = React.useState(false);
  /** The DPI of the copy just saved: the choice above can change after it. */
  const [doneDpi, setDoneDpi] = React.useState<number | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [refused, setRefused] = React.useState<"unreadable" | "heic" | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  // The button comes onto the screen with the file just chosen.
  const actionRow = React.useRef<HTMLDivElement>(null);
  const showAction = useShowOnce(actionRow, loaded?.pickedAt ?? 0);
  React.useEffect(() => {
    if (loaded) showAction();
  }, [loaded, showAction]);
  const prevUrlRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    track({ name: "tool_view", tool: "dpi-converter" });
  }, []);

  React.useEffect(() => {
    return () => {
      if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current);
    };
  }, []);

  // Only the last file chosen counts: checking an earlier one can end later.
  const turn = React.useRef(0);
  const processFile = React.useCallback(async (file: File) => {
    const pickedAt = performance.now();
    const mine = ++turn.current;
    const refuse = (why: "unreadable" | "heic") => {
      // The same file can be chosen again, for example once it has been repaired.
      if (inputRef.current) inputRef.current.value = "";
      setRefused(why);
    };
    setRefused(null);
    // The name lies often enough: a PNG called photo.jpg used to come back untouched
    // under "tagged 200 DPI" (30 Dec 2026).
    let type: string | null;
    try {
      type = await realImageType(file);
    } catch (error) {
      console.error("[dpi-converter] could not read the file", error);
      if (mine === turn.current) refuse("unreadable");
      return;
    }
    if (mine !== turn.current) return;
    if (type === "image/heic") return refuse("heic");

    const isJpeg = type === "image/jpeg";
    const previewUrl = URL.createObjectURL(file);
    if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current);
    prevUrlRef.current = previewUrl;
    const img = new Image();
    img.onload = async () => {
      const current = isJpeg ? await readBlobDensityDpi(file) : null;
      if (mine !== turn.current) return;
      setLoaded({
        file,
        isJpeg,
        misnamed: /\.jpe?g$/i.test(file.name) ? OTHER_KINDS[type ?? ""] ?? null : null,
        current,
        widthPx: img.naturalWidth,
        heightPx: img.naturalHeight,
        previewUrl,
        pickedAt,
      });
      setDoneDpi(null);
      setFailed(false);
      track({ name: "tool_success", tool: "dpi-converter" });
    };
    img.onerror = () => {
      if (mine !== turn.current) return;
      URL.revokeObjectURL(previewUrl);
      prevUrlRef.current = null;
      refuse("unreadable");
    };
    img.src = previewUrl;
  }, []);

  const handleDrop = React.useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) void processFile(file);
    },
    [processFile]
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
  };

  const apply = async () => {
    if (!loaded || !loaded.isJpeg) return;
    // A half-typed number (the button tapped before the box is left).
    const dpi = Math.max(MIN_DPI, targetDpi);
    if (dpi !== targetDpi) setTargetDpi(dpi);
    setDoneDpi(null);
    setFailed(false);
    try {
      const out = await setBlobDensityDpi(loaded.file, dpi);
      const saved = await readBlobDensityDpi(out);
      if (saved?.x !== dpi || saved.y !== dpi) throw new Error(`the copy reads ${saved?.x ?? "no"} DPI`);
      const base = loaded.file.name.replace(/\.[^.]+$/, "");
      downloadBlob(out, `${base}-${dpi}dpi.jpg`);
      setDoneDpi(dpi);
      track({ name: "download", tool: "dpi-converter", format: "jpg" });
    } catch (error) {
      console.error("[dpi-converter] could not set the DPI", error);
      setFailed(true);
    }
  };

  const reset = () => {
    setLoaded(null);
    setDoneDpi(null);
    setFailed(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  if (!loaded) {
    return (
      <div className="space-y-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={dropBox({ over: dragging })}
        >
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/jpg"
            className="hidden"
            onChange={handleInputChange}
          />
          <DropCorners />
          <p className="rf-drop-title">Drop your JPG here</p>
          <p className="rf-drop-sub">
            Sets the DPI tag without re-compressing — the pixels stay identical
          </p>
          <Button
            variant="cta"
            size="lg"
            className="mt-4 w-full max-w-[25rem]"
            onClick={(e) => {
              e.stopPropagation();
              inputRef.current?.click();
            }}
          >
            Choose file
          </Button>
        </div>
        {refused === "unreadable" && (
          <p ref={revealNote} role="alert" className={`scroll-mb-40 scroll-mt-20 ${ERROR_NOTE}`}>
            Could not read that file as a JPG. Choose another one.
          </p>
        )}
        {refused === "heic" && (
          <div ref={revealNote} role="alert" className="scroll-mb-40 scroll-mt-20">
            <ConvertFirst>This is a HEIC photo, the kind iPhones save.</ConvertFirst>
          </div>
        )}
      </div>
    );
  }

  const differentFile = (
    <Button variant="outline" size="sm" onClick={reset}>
      <RefreshCcw className="h-4 w-4" strokeWidth={1.75} /> Different file
    </Button>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={loaded.previewUrl}
          alt="Selected image"
          className="h-24 w-20 flex-shrink-0 rounded-md border border-hairline object-cover shadow-sm"
        />
        <div className="space-y-1 text-sm">
          <p className="font-medium text-foreground">{loaded.file.name}</p>
          <p className="text-muted-foreground">
            {loaded.widthPx} × {loaded.heightPx} px · {formatKb(loaded.file.size)}
          </p>
          <p className="text-muted-foreground">
            Current DPI:{" "}
            <span className="font-mono text-foreground">
              {describeCurrent(loaded.current)}
            </span>
          </p>
        </div>
      </div>

      {!loaded.isJpeg ? (
        <>
          <ConvertFirst>
            {loaded.misnamed
              ? `This file is really a ${loaded.misnamed}, even though its name ends in .jpg.`
              : "This tool changes the DPI of JPG files only."}
          </ConvertFirst>
          {differentFile}
        </>
      ) : (
        <>
          <fieldset>
            <legend className="eyebrow mb-2 block text-xs">Set DPI to</legend>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.dpi}
                  onClick={() => setTargetDpi(p.dpi)}
                  title={p.hint}
                  className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                    targetDpi === p.dpi
                      ? "border-brand bg-brand text-white"
                      : "border-hairline-strong bg-background text-foreground hover:bg-accent/40"
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <label className="flex items-center gap-2 rounded-md border border-hairline-strong bg-background px-3 py-2 text-sm">
                <span className="text-muted-foreground">Custom</span>
                <input
                  type="text"
                  {...dpiField}
                  className="h-7 w-20 rounded border border-hairline bg-background px-2 font-mono text-[14px]"
                />
              </label>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {PRESETS.find((p) => p.dpi === targetDpi)?.hint ??
                `Your own DPI, from ${MIN_DPI} to ${MAX_DPI}`}
            </p>
          </fieldset>

          <div ref={actionRow} className="flex scroll-mb-40 scroll-mt-20 flex-wrap items-center gap-3">
            <Button variant="cta" size="sm" onClick={apply}>
              <Download className="h-4 w-4" strokeWidth={1.75} /> Set to {targetDpi}{" "}
              DPI &amp; download
            </Button>
            {differentFile}
          </div>

          {failed && (
            <p role="alert" className={ERROR_NOTE}>
              The DPI of this file couldn&apos;t be changed. Choose another one.
            </p>
          )}
          {doneDpi !== null && (
            <p className="rounded-lg border border-green-200 bg-green-50/60 px-4 py-2 text-sm text-green-800 dark:border-green-800 dark:bg-green-950/30 dark:text-green-300">
              Downloaded a copy tagged {doneDpi} DPI. The pixels are byte-for-byte
              unchanged — only the metadata was rewritten.
            </p>
          )}
          <SupportInline />
        </>
      )}
    </div>
  );
}
