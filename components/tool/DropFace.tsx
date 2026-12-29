import * as React from "react";
import { FileUp } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * How an upload box looks while it is empty: navy, four gold corners and one
 * gold button that says what to do (app/refined/drop.css). Looks only. Each
 * tool keeps its own box element, with its clicks, keys, drops and file input.
 */
export function dropBox({ over, off, quiet }: { over?: boolean; off?: boolean; quiet?: boolean } = {}): string {
  // Files are in and the box only adds more: it steps back, so the gold button
  // on the page is the next step (merge, save, download).
  if (quiet) {
    return cn(
      "flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-hairline-strong bg-paper p-4 text-center transition-colors hover:bg-accent/40",
      off && "pointer-events-none opacity-50"
    );
  }
  return cn("rf-drop rf-drop-card", over && "rf-is-over", off && "rf-is-off");
}

export function DropCorners() {
  return (
    <span className="rf-drop-corners" aria-hidden="true">
      <i /><i /><i /><i />
    </span>
  );
}

/** What goes inside the box. The box is the button, so nothing here is one. */
export function DropFace({
  title,
  hint,
  note,
  icon,
  inline = false,
  quiet = false,
}: {
  title: React.ReactNode;
  hint?: React.ReactNode;
  /** A small last line, such as "Processed locally on your device". */
  note?: React.ReactNode;
  icon?: React.ReactNode;
  /** Spans instead of a div and paragraphs, for a box that is a <label>. */
  inline?: boolean;
  /** Goes with dropBox({ quiet: true }). */
  quiet?: boolean;
}) {
  const Block = inline ? "span" : "div";
  const Line = inline ? "span" : "p";
  if (quiet) {
    return (
      <>
        <Line className="flex items-center justify-center gap-2 text-sm font-semibold tracking-tight [&_svg]:h-5 [&_svg]:w-5 [&_svg]:shrink-0 [&_svg]:text-brand">
          {icon ?? <FileUp strokeWidth={1.75} aria-hidden="true" />}
          <span>{title}</span>
        </Line>
        {hint && <Line className="text-xs text-muted-foreground">{hint}</Line>}
        {note && <Line className="inline-flex items-center gap-1.5 text-xs text-ink-soft">{note}</Line>}
      </>
    );
  }
  return (
    <>
      <DropCorners />
      <Block className="rf-drop-face">
        <Line className="rf-btn-gold">
          {icon ?? <FileUp strokeWidth={1.75} aria-hidden="true" />}
          <span>{title}</span>
        </Line>
        {hint && <Line className="rf-drop-sub">{hint}</Line>}
        {note && <Line className="rf-drop-note">{note}</Line>}
      </Block>
    </>
  );
}
