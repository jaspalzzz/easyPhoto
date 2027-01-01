"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { sizeName, type SmallLimit } from "@/lib/pdfSizeLimit";

/** Asks what a limit under the smallest one meant. Goes below the main button, so nothing moves under the finger. */
export const PdfSmallLimitNote = React.forwardRef<
  HTMLDivElement,
  { small: SmallLimit; minKb: number; onChoose: (kb: number) => void }
>(function PdfSmallLimitNote({ small, minKb, onChoose }, ref) {
  return (
    <div
      ref={ref}
      role="alert"
      className="scroll-mb-40 scroll-mt-20 space-y-3 border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
    >
      <p>
        The smallest limit here is {minKb} KB.
        {small.meantKb !== null && ` Did you mean ${sizeName(small.meantKb)}?`}
      </p>
      <div className="flex flex-wrap gap-2">
        {small.meantKb !== null && (
          <Button variant="outline" className="h-11" onClick={() => onChoose(small.meantKb!)}>
            Yes, {sizeName(small.meantKb)}
          </Button>
        )}
        <Button variant="outline" className="h-11" onClick={() => onChoose(minKb)}>
          {small.meantKb !== null ? "No, " : "Use "}{minKb} KB
        </Button>
      </div>
    </div>
  );
});
