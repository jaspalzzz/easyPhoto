"use client";

import * as React from "react";
import { readKb, readWholeNumber, typedNumberText, type TypedKb } from "@/lib/readNumber";

/**
 * A numeric text field that stays editable while you are typing it.
 *
 * The bug this exists to prevent: clamping inside `onChange` rewrites the value
 * on every keystroke, so a number can become impossible to enter. The KB target
 * field clamped to its 5 KB floor per keystroke, which turned the leading "1" of
 * "100" into "5" — "100" and "200" could never be typed while "500" and "54"
 * worked. The milder form of the same defect is that backspacing to an empty
 * field snaps it straight back to the minimum, so the value cannot be retyped —
 * painful on a phone, where select-all is fiddly.
 *
 * The rule: while the field has focus it holds whatever the user is typing,
 * including an empty string. The floor is applied on blur, when the value is
 * actually finished. An upper bound is applied as you type, because a cap can
 * never block a prefix (any prefix of a valid number is smaller than it), while
 * a floor always can.
 *
 * What was typed is read, never stripped and joined: "300.5" is 300, and Hindi
 * digits are digits. With `kb`, the box also takes "2 MB" and "20-50" (see
 * lib/readNumber) and shows the KB it understood once it is left.
 *
 * Use `type="text" inputMode="numeric"` on the input rather than
 * `type="number"`: a number input silently discards the intermediate states we
 * rely on here, and still shows the numeric keypad on mobile via inputMode.
 */
export function useNumericField(
  /** Current committed value, owned by the caller. */
  value: number,
  /** Called with a usable number as the user types, and again on blur. */
  onCommit: (next: number) => void,
  options: {
    min?: number;
    max?: number;
    /** Committed when the field is left empty, for a field that can be "automatic". Default: the last number. */
    empty?: number;
    /** A file-size box: also understands KB, MB and ranges. */
    kb?: boolean;
    /** Called when the box is left, with what was read (null: no number in it) and what was committed. */
    onRead?: (read: TypedKb | null, committed: number) => void;
  } = {}
) {
  const { min = 0, max = Number.MAX_SAFE_INTEGER } = options;
  const [text, setText] = React.useState(String(value));
  // The number our own typing just committed, so its echo through `value` does
  // not rewrite "2 MB" or "20-50" under the visitor's cursor.
  const typed = React.useRef<number | null>(null);
  // The number to go back to when the box is left empty.
  const lastGood = React.useRef(value);

  // Reflect changes made elsewhere (a preset button, a new source image) into
  // the field.
  React.useEffect(() => {
    const echo = typed.current === value;
    typed.current = null;
    if (echo) return;
    lastGood.current = value;
    setText(String(value));
  }, [value]);

  const clamp = (n: number) => Math.min(max, Math.max(min, Math.floor(n)));
  const read = (raw: string): TypedKb | null => {
    if (options.kb) return readKb(raw);
    const kb = readWholeNumber(raw);
    return kb === null ? null : { kb };
  };

  return {
    value: text,
    inputMode: "numeric" as const,
    // A KB box takes words such as "2 MB"; a browser would call them invalid.
    pattern: options.kb ? undefined : "[0-9]*",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = options.kb ? e.target.value : typedNumberText(e.target.value);
      setText(raw);
      const got = read(raw);
      if (!got) {
        // An empty field is a legitimate mid-edit state, so the text stays. What is
        // committed is what leaving it gives, not the last digit deleted: clearing "50"
        // and pressing Enter made a 5 KB file (30 Dec 2026).
        if (options.empty === undefined) {
          typed.current = lastGood.current;
          onCommit(lastGood.current);
        }
        return;
      }
      // Cap only. Applying `min` here is what breaks typing.
      const next = Math.min(max, got.kb);
      typed.current = next;
      onCommit(next);
    },
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      // Read the DOM, not the `text` closure, so the result cannot depend on
      // React re-render timing.
      const got = read(e.currentTarget.value);
      typed.current = null;
      if (!got && options.empty !== undefined) {
        // The caller's own number comes back through `value`.
        setText(String(value));
        onCommit(options.empty);
        options.onRead?.(null, options.empty);
        return;
      }
      const fixed = clamp(got ? got.kb : lastGood.current);
      lastGood.current = fixed;
      setText(String(fixed));
      onCommit(fixed);
      options.onRead?.(got, fixed);
    },
  };
}
