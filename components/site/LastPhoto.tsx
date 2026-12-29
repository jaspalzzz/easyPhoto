"use client";

import * as React from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Above an empty upload box, for a visitor who pressed Back after "Continue
 * editing": their photo again in one tap. Nothing runs by itself. Loaded with
 * loadLastPhoto (lib/workflowHandoff.ts), only when there is a photo to offer.
 */
export default function LastPhoto({ file, photo, onFile }: {
  file: File;
  /** Or a signature. */
  photo: boolean;
  onFile: (file: File) => void;
}): React.ReactNode {
  const row = React.useRef<HTMLDivElement>(null);
  // Back leaves the page as far down as it was, and without the photo it is shorter.
  // A frame later, because the browser restores that place after React has drawn.
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => { row.current?.scrollIntoView({ block: "nearest" }); });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div ref={row} className="mb-3 flex scroll-mb-40 scroll-mt-20 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-hairline bg-card p-3">
      <Button variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={() => onFile(file)}>
        <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
        {photo ? "Use your last photo again" : "Use your last signature again"}
      </Button>
      <span className="min-w-0 max-w-full truncate text-xs text-ink-soft">{file.name}</span>
    </div>
  );
}
