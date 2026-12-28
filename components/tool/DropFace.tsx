import * as React from "react";
import { FileUp } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * How an upload box looks while it is empty: navy, four gold corners and one
 * gold button that says what to do (app/refined/drop.css). Looks only. Each
 * tool keeps its own box element, with its clicks, keys, drops and file input.
 */
export function dropBox({ over, off }: { over?: boolean; off?: boolean } = {}): string {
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
}: {
  title: React.ReactNode;
  hint?: React.ReactNode;
  /** A small last line, such as "Processed locally on your device". */
  note?: React.ReactNode;
  icon?: React.ReactNode;
  /** Spans instead of a div and paragraphs, for a box that is a <label>. */
  inline?: boolean;
}) {
  const Block = inline ? "span" : "div";
  const Line = inline ? "span" : "p";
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
