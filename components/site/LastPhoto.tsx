"use client";

import * as React from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { photoLeftHere, type WorkflowAssetKind } from "@/lib/workflowHandoff";

/**
 * Above an empty upload box, for a visitor who pressed Back after "Continue
 * editing": their photo again in one tap. Nothing runs by itself.
 */
export function LastPhoto({ kinds, onFile }: {
  /** What the tool takes, the same list it gives to photoOnPage. */
  kinds: readonly WorkflowAssetKind[];
  onFile: (file: File) => void;
}) {
  const [file, setFile] = React.useState<File | null>(null);
  const row = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => setFile(photoLeftHere(kinds)), [kinds]);
  // Back leaves the page as far down as it was, and without the photo it is shorter.
  React.useEffect(() => {
    if (file) row.current?.scrollIntoView({ block: "nearest" });
  }, [file]);

  if (!file) return null;
  return (
    <div ref={row} className="mb-3 flex scroll-mb-40 scroll-mt-20 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-hairline bg-card p-3">
      <Button variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={() => onFile(file)}>
        <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
        {kinds.includes("photo") ? "Use your last photo again" : "Use your last signature again"}
      </Button>
      <span className="min-w-0 max-w-full truncate text-xs text-ink-soft">{file.name}</span>
    </div>
  );
}
