import * as React from "react";
import { Button } from "@/components/ui/button";
import type { InkColour } from "@/lib/inkColour";
import { FAINT_SIGNATURE, NOT_A_SIGNATURE } from "@/lib/toolWords";
import type { QuarterTurns } from "@/lib/turnImage";

/**
 * What the signature tool says beside a finished file. It loads together with the code
 * that reads the photo: nobody sees it before that, and the exam pages start sooner.
 */

/** What the visitor should know about the signature in the finished file. */
export interface SignatureNotes {
  looksLikePhoto: boolean;
  /** Something besides the signature is left in it. */
  strayMarks: boolean;
  strokesLost: boolean;
  faint: boolean;
  /** It seems to lie on its side. */
  sideways: boolean;
  /** How often the visitor had turned the picture. */
  turns: QuarterTurns;
  /** Null when it isn't clear. */
  inkColour: InkColour | null;
}

const NOTICE =
  "border-l-2 border-amber-500 bg-amber-50/60 p-2 text-xs text-amber-900 leading-normal dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300";

/** One thing to know about the file, with the way to put it right. It never stops the download. */
function Notice({
  children,
  action,
  disabled,
  onAction,
}: {
  children: React.ReactNode;
  action?: string;
  disabled?: boolean;
  onAction?: () => void;
}) {
  return (
    <div role="status" className={`${NOTICE} flex flex-wrap items-center justify-between gap-2`}>
      <span className="min-w-0 flex-1 basis-44">{children}</span>
      {action && (
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onAction}>
          {action}
        </Button>
      )}
    </div>
  );
}

/** It may lie on its side, and the visitor hasn't turned it. */
const asksToTurn = (notes: SignatureNotes) => notes.sideways && !notes.turns && !notes.looksLikePhoto;

export function PictureNotes({
  notes,
  sheet,
  cropped,
  busy,
  onTurn,
  onErase,
}: {
  notes: SignatureNotes;
  /** The exam wants several signatures on one sheet. */
  sheet: boolean;
  cropped: boolean;
  busy: boolean;
  onTurn: () => void;
  /** Left out while the eraser is on. */
  onErase?: () => void;
}) {
  return (
    <>
      {notes.looksLikePhoto ? (
        <Notice>{NOT_A_SIGNATURE}</Notice>
      ) : (
        <>
          {asksToTurn(notes) && (
            <Notice action="Turn it" disabled={busy} onAction={onTurn}>
              Is your {sheet ? "sheet" : "signature"} sideways?
            </Notice>
          )}
          {/* In the same place: which way round it lay can't be told. */}
          {!notes.sideways && notes.turns % 2 === 1 && (
            <Notice action="Turn it over" disabled={busy} onAction={() => { onTurn(); onTurn(); }}>
              Is it upside down now?
            </Notice>
          )}
          {notes.strayMarks && (
            <Notice action={onErase && "Rub them out"} onAction={onErase}>
              There are other marks in the picture. Rub them out, or take a new photo of only the paper.
            </Notice>
          )}
          {notes.strokesLost && (
            <Notice>Some thin strokes are missing. Take a closer photo of your signature.</Notice>
          )}
          {notes.faint && <Notice>{FAINT_SIGNATURE}</Notice>}
        </>
      )}
      {!cropped && <p className={NOTICE}>We couldn&apos;t find the signature. Use a darker pen, or take a closer photo.</p>}
    </>
  );
}

/** The ink the exam takes, unless the signature is in it. */
export function InkNote({ notes, exam, ink }: { notes: SignatureNotes; exam: string; ink: InkColour[] }) {
  const { inkColour, looksLikePhoto } = notes;
  if (looksLikePhoto || (inkColour && ink.includes(inkColour))) return null;
  const allowed = [...ink].reverse().join(" or ");
  return inkColour ? (
    <Notice>
      {exam}: sign in {allowed} ink. This looks {inkColour}. Sign again with a {ink[0]} pen.
    </Notice>
  ) : (
    <p className="text-xs text-muted-foreground">
      {exam}: sign in {allowed} ink.
    </p>
  );
}

/** Fewer signatures on the sheet than the exam wants. Not said of a sheet that may lie on its side. */
export function CountNote({ notes, exam, found, needs }: { notes: SignatureNotes; exam: string; found: number; needs: number }) {
  if (found >= needs || asksToTurn(notes)) return null;
  return (
    <p role="alert" className={NOTICE}>
      {found === 0 ? "No signature found" : `Only ${found} signature${found === 1 ? "" : "s"} found`} —
      {" "}{exam} needs your signature {needs} times, one below
      another, on one image. Sign {needs} times on plain white paper with clear space between them, then upload
      a new photo of the sheet.
    </p>
  );
}

/** What the exam publishes and this file does not meet. */
export function ExamNote({ exam, needs, onUse }: { exam: string; needs: string; onUse: () => void }) {
  return (
    <Notice action={`Use ${exam} settings`} onAction={onUse}>
      {exam}: the signature must be {needs}. This file is different.
    </Notice>
  );
}
