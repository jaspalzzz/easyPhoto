"use client";

import * as React from "react";
import { FileCheck2, Loader2 } from "lucide-react";

function Thumb({ blob, busy }: { blob?: Blob; busy?: boolean }) {
  const [url, setUrl] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!blob) return;
    const made = URL.createObjectURL(blob);
    setUrl(made);
    return () => {
      setUrl(null);
      URL.revokeObjectURL(made);
    };
  }, [blob]);
  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded border border-hairline bg-white">
      {busy ? (
        <Loader2 className="h-5 w-5 animate-spin text-brand" strokeWidth={1.75} />
      ) : url ? (
        // Some browsers can't draw a HEIC: the words beside it still say it is here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="max-h-full max-w-full object-contain" onError={() => setUrl(null)} />
      ) : (
        <FileCheck2 className="h-5 w-5 text-brand" strokeWidth={1.75} />
      )}
    </span>
  );
}

/**
 * A file that came along from another tool, seen as soon as the Exam Kit opens. It had
 * arrived before too, but nothing said so, and people chose it again.
 */
export function KitArrived({
  files,
  busy,
  children,
}: {
  files: (Blob | undefined)[];
  /** Being made: its place is kept. */
  busy?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-brand/25 bg-brand-soft/20 p-3">
      {files.map((blob, i) => (
        <Thumb key={i} blob={blob} busy={busy} />
      ))}
      <div className="min-w-0 space-y-1 text-sm text-ink">{children}</div>
    </div>
  );
}
