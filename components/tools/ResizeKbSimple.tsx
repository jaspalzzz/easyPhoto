"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScanOverlay } from "@/components/site/ScanProgress";
import { formatKb, kbFloorBytes } from "@/lib/utils";
import { PreviewFrame } from "./ImageToolShell";

/**
 * The pieces of ResizeKbBody's `simple` layout (/tools/resize-kb/). They only
 * show things: every size, crop and file is still made in ResizeKbBody.
 */

interface Picture {
  url: string;
  alt: string;
}

/** One picture of a fixed height, so a result doesn't move the page. */
export function SimplePhoto({
  before,
  after,
  details,
  view,
  onView,
  working,
}: {
  before: Picture;
  after: Picture | null;
  /** The chosen photo's pixels and KB, until there is a result to compare with. */
  details: string;
  view: "before" | "after";
  onView: (view: "before" | "after") => void;
  working: boolean;
}) {
  const shown = after && view === "after" ? after : before;
  return (
    <div>
      <PreviewFrame>
        <div
          className="relative flex h-52 w-full items-center justify-center overflow-hidden rounded-md sm:h-80"
          aria-busy={working || undefined}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown.url} alt={shown.alt} className="h-full w-full rounded-md object-contain" />
          {working && <ScanOverlay />}
        </div>
      </PreviewFrame>
      {/* One height with or without a result, so the buttons below stay put. */}
      <div className="mt-2 flex h-9 items-center justify-center gap-2">
        {!after && <p className="text-sm text-muted-foreground">{details}</p>}
        {after &&
          (["before", "after"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => onView(v)}
              className={`h-9 rounded-full border px-4 text-xs font-medium ${
                view === v
                  ? "border-transparent bg-brand-soft text-foreground"
                  : "border-hairline-strong text-muted-foreground"
              }`}
            >
              {v === "before" ? "Before" : "After"}
            </button>
          ))}
      </div>
    </div>
  );
}

/** The page's one question, answered with a tap. */
export function SizeQuestion({
  question = "What size do you need?",
  sizes,
  chosen,
  disabled,
  lastTime,
  onPick,
}: {
  question?: string;
  sizes: readonly number[];
  /** The size the file on screen was made for. */
  chosen?: number;
  disabled: boolean;
  /** The size downloaded on an earlier visit, offered as one tap. */
  lastTime?: number | null;
  onPick: (kb: number) => void;
}) {
  const id = React.useId();
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="text-base font-semibold text-ink">
        {question}
      </p>
      {/* In pairs that share a row while the words fit: four across, or two and two on a
          small phone or with large text, where the sizes ran into each other. */}
      <div className="mt-2 flex flex-wrap gap-2">
        {sizes.map((_, i) => i).filter((i) => i % 2 === 0).map((i) => (
          <div key={sizes[i]} className="grid min-w-[7.75rem] flex-1 grid-cols-2 gap-2">
            {sizes.slice(i, i + 2).map((kb) => (
              <Button
                key={kb}
                type="button"
                variant={chosen === kb ? "default" : "outline"}
                aria-pressed={chosen === kb}
                className="h-12 px-1 font-semibold sm:text-[15px]"
                disabled={disabled}
                onClick={() => onPick(kb)}
              >
                {kb} KB
              </Button>
            ))}
          </div>
        ))}
      </div>
      {!!lastTime && (
        <Button type="button" variant="outline" className="mt-2 h-auto min-h-11 w-full whitespace-normal px-1" disabled={disabled} onClick={() => onPick(lastTime)}>
          Same as last time: {lastTime} KB
        </Button>
      )}
    </div>
  );
}

export interface SimpleResultFile {
  bytes: number;
  width: number;
  height: number;
  underCap: boolean;
  target: number;
  floorKb?: number;
  typedPx?: { width: number; height: number };
  asked?: string;
  typedDpi?: number;
}

/** What came out, against what was asked for. */
export function describeResult(file: SimpleResultFile): { ok: boolean; text: string } {
  const size = formatKb(file.bytes);
  if (file.typedPx && (file.width !== file.typedPx.width || file.height !== file.typedPx.height)) {
    return { ok: false, text: `${size}, but not the ${file.asked} you asked for` };
  }
  if (!file.underCap) {
    // The limit counts 1 KB as 1,000 bytes and the size shown as 1,024, so a
    // file just over 50 KB can read 49.3 KB.
    const over = file.bytes > file.target * 1024 ? size : "Slightly";
    return { ok: false, text: `${over}${over === size ? "," : ""} over your ${file.target} KB limit` };
  }
  if (file.floorKb && file.bytes < kbFloorBytes(file.floorKb)) {
    return { ok: false, text: `${size}, below your ${file.floorKb} KB minimum` };
  }
  return {
    ok: true,
    text: file.floorKb
      ? `Done: ${size}, between ${file.floorKb} and ${file.target} KB`
      : `Done: ${size}, under ${file.target} KB`,
  };
}

/** "3.5 × 4.5 cm at 300 DPI, ", or just the DPI when pixels were typed. */
function describeDpi({ asked, typedDpi }: SimpleResultFile): string {
  if (!typedDpi) return "";
  return asked?.includes("DPI") ? `${asked}, ` : `${typedDpi} DPI, `;
}

export function SimpleResultLine({
  file,
  original,
}: {
  file: SimpleResultFile;
  original: { width: number; height: number; bytes: number };
}) {
  const { ok, text } = describeResult(file);
  const Icon = ok ? CheckCircle2 : AlertTriangle;
  return (
    <div role="status" className="ep-fade-in flex items-start gap-2">
      <Icon
        className={`mt-0.5 h-5 w-5 shrink-0 ${ok ? "text-[hsl(142_55%_34%)] dark:text-[hsl(142_50%_60%)]" : "text-[hsl(32_80%_42%)] dark:text-[hsl(38_92%_60%)]"}`}
        strokeWidth={2}
        aria-hidden="true"
      />
      <div>
        <p className="text-balance font-semibold text-ink">{text}</p>
        <p className="text-balance text-sm text-muted-foreground">
          {file.width} × {file.height} px, {describeDpi(file)}JPG. It was {original.width} × {original.height} px,{" "}
          {formatKb(original.bytes)}.
        </p>
      </div>
    </div>
  );
}

/** Everything most people don't need. Says what is in use, so closing it hides no choice. */
export function MoreOptions({
  open,
  onToggle,
  inUse,
  contents = "Minimum KB, pixels, cm, DPI, crop, white background",
  children,
}: {
  open: boolean;
  onToggle: () => void;
  inUse: string[];
  /** What is inside, shown while none of it is in use. */
  contents?: string;
  children: React.ReactNode;
}) {
  const id = React.useId();
  return (
    <div className="border-t border-hairline pt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={onToggle}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        <span>
          <span className="block text-sm font-medium text-ink">More options</span>
          <span className="block text-sm text-muted-foreground">
            {inUse.length > 0
              ? `In use: ${inUse.join(", ")}`
              : contents}
          </span>
        </span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div id={id} className="space-y-4 pt-3">
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * The place for the wait and the result. It sits above More options, so when a
 * setting there makes the file out of date, the space stays and says so.
 * Closed up, it pulled the box being typed in off the screen (27 Dec 2026).
 */
export function ResultSpace({
  filled,
  hold = true,
  note,
  className,
  spaceRef,
  children,
}: {
  filled: boolean;
  /** False closes the space, for when an error was just shown instead. */
  hold?: boolean;
  /** Shown in the space while it is empty. */
  note: React.ReactNode;
  className: string;
  spaceRef?: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}) {
  const own = React.useRef<HTMLDivElement>(null);
  const box = spaceRef ?? own;
  // The last height with something in it; null until then.
  const [held, setHeld] = React.useState<number | null>(null);
  React.useLayoutEffect(() => {
    if (filled) setHeld(box.current?.offsetHeight ?? null);
    else if (!hold) setHeld(null);
    // children: new on each render, which is when the height can have changed.
  }, [filled, hold, box, children]);
  if (!filled && (held === null || !hold)) return null;
  return (
    <div ref={box} className={className} style={filled ? undefined : { minHeight: held ?? undefined }}>
      {filled ? children : <div role={typeof note === "string" ? "status" : undefined} className="text-sm text-muted-foreground">{note}</div>}
    </div>
  );
}
