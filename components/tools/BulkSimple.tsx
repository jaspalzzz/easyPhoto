"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Image as ImageIcon } from "lucide-react";
import type { BulkSummary } from "@/lib/bulk";
import { formatKb } from "@/lib/utils";

/**
 * The pieces of BulkTool's `simple` layout (/tools/resize-kb/, many photos).
 * They only show things: every file is still made in BulkTool.
 */

/** Tiles on a phone and from Tailwind's sm: up. Few, so a weak phone decodes few photos. */
const PHONE_TILES = 4;
const WIDE_TILES = 9;

/** The chosen photos, the first few as pictures. */
export function PhotoTiles({ files }: { files: readonly File[] }) {
  const [urls, setUrls] = React.useState<string[]>([]);
  React.useEffect(() => {
    const made = files.slice(0, WIDE_TILES).map((file) => URL.createObjectURL(file));
    setUrls(made);
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  return (
    <ul className="grid grid-cols-4 gap-2 sm:grid-cols-3" aria-label="Your photos">
      {files.slice(0, WIDE_TILES).map((file, i) => (
        <li
          key={`${file.name}-${i}`}
          className={`relative flex aspect-square items-center justify-center overflow-hidden rounded-md border border-hairline bg-background ${i >= PHONE_TILES ? "hidden sm:flex" : ""}`}
        >
          <Tile url={urls[i]} name={file.name} />
          {i === PHONE_TILES - 1 && <MoreCount n={files.length - PHONE_TILES} className="sm:hidden" />}
          {i === WIDE_TILES - 1 && <MoreCount n={files.length - WIDE_TILES} />}
        </li>
      ))}
    </ul>
  );
}

function Tile({ url, name }: { url: string | undefined; name: string }) {
  // Most browsers can't show a HEIC photo before it is converted.
  const [broken, setBroken] = React.useState(false);
  React.useEffect(() => setBroken(false), [url]);
  if (!url || broken) {
    return <ImageIcon className="h-6 w-6 text-muted-foreground" strokeWidth={1.5} role="img" aria-label={name} />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={name} loading="lazy" decoding="async" onError={() => setBroken(true)} className="h-full w-full object-cover" />
  );
}

function MoreCount({ n, className = "" }: { n: number; className?: string }) {
  if (n <= 0) return null;
  return (
    <span className={`absolute inset-0 flex items-center justify-center bg-ink/70 text-base font-semibold text-paper ${className}`}>
      +{n}
    </span>
  );
}

/** Said before Download: the cut is placed for a head high in the photo, but nobody has looked for it. */
export const cropNote = (n: number) =>
  `${n} ${n === 1 ? "photo had its" : "photos had their"} edges cut to make this shape. Check ${n === 1 ? "it" : "them"} before you use ${n === 1 ? "it" : "them"}.`;

/** What came out of a run, before the Download button. */
export function BulkSummaryLine({
  summary,
  chosen,
  reduced,
  shrunk,
  cropped,
  maxKb,
  minKb,
}: {
  summary: BulkSummary;
  /** Photos in the run. More than `summary.total` when it was stopped. */
  chosen: number;
  /** Ready files whose quality had to drop a lot. */
  reduced: number;
  /** Ready files with fewer pixels than the photo, though nobody asked for that. */
  shrunk: number;
  /** Ready files that lost their edges to the width and height asked for. */
  cropped: number;
  maxKb: number | null;
  minKb: number | null;
}) {
  const { ok, text } = describeBulk(summary, chosen, maxKb, minKb);
  const Icon = ok ? CheckCircle2 : AlertCircle;
  const notes = [
    summary.failed > 0 && `${summary.failed} ${summary.failed === 1 ? "needs a look and isn't" : "need a look and aren't"} in the download. See why in the list below.`,
    cropped > 0 && `${cropNote(cropped)} If a head is cut, make that photo on its own: there you can move the crop.`,
    reduced > 0 && `${reduced} lost a lot of quality to fit. Check ${reduced === 1 ? "it's" : "they're"} still clear.`,
    shrunk > 0 && `${shrunk} ${shrunk === 1 ? "has" : "have"} fewer pixels than your original. See why in the list below.`,
  ].filter((note): note is string => !!note);
  return (
    <div className="flex items-start gap-2">
      <Icon
        className={`mt-0.5 h-5 w-5 shrink-0 ${ok ? "text-[hsl(142_55%_34%)] dark:text-[hsl(142_50%_60%)]" : "text-[hsl(32_80%_42%)] dark:text-[hsl(38_92%_60%)]"}`}
        strokeWidth={2}
        aria-hidden="true"
      />
      <div className="space-y-1">
        <p className="text-balance font-semibold text-ink">{text}</p>
        {summary.passed > 0 && <p className="text-sm text-muted-foreground">{formatKb(summary.bytes)} in all</p>}
        {notes.map((note) => (
          <p key={note} className="text-sm text-amber-900 dark:text-amber-200">{note}</p>
        ))}
      </div>
    </div>
  );
}

/** A run in one line. Never "Done" for a run that was stopped or made nothing. */
export function describeBulk(
  { total, passed, failed }: BulkSummary,
  chosen: number,
  maxKb: number | null,
  minKb: number | null,
): { ok: boolean; text: string } {
  // A minimum alone is never run (see BulkTool), so there is nothing to claim for it.
  const size = maxKb === null ? "" : minKb === null ? `under ${maxKb} KB` : `between ${minKb} and ${maxKb} KB`;
  if (total < chosen) {
    return { ok: false, text: `Stopped: ${passed} of ${chosen} photos made${size && passed > 0 ? `, ${passed > 1 ? "all " : ""}${size}` : ""}` };
  }
  if (passed === 0) {
    return { ok: false, text: `Couldn't make ${total === 1 ? "this photo" : `any of the ${total} photos`}${size && ` ${size}`}` };
  }
  const count = failed > 0 ? `${passed} of ${total} photos` : total === 1 ? "1 photo" : `all ${total} photos`;
  return { ok: failed === 0, text: `Done: ${count} ${size || "ready"}` };
}
