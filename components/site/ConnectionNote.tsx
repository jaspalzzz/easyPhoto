"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CONNECTION_LOST } from "@/lib/loadError";

/** The connection dropped, the file is fine, and one button tries again. */
export function ConnectionNote({ busy = false, onAgain }: { busy?: boolean; onAgain: () => void }) {
  const box = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    box.current?.scrollIntoView?.({ block: "nearest" });
    // The button pressed was switched off meanwhile, which drops the keyboard's place.
    if (document.activeElement === document.body) box.current?.querySelector("button")?.focus({ preventScroll: true });
  }, []);
  return (
    <div
      ref={box}
      className="scroll-mb-40 scroll-mt-20 space-y-2 border-l-2 border-amber-500 bg-amber-50 py-2 pl-3 pr-2 text-left text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-950 dark:text-amber-300"
    >
      <p role="alert">{CONNECTION_LOST}</p>
      <Button type="button" variant="outline" size="sm" className="h-10" aria-disabled={busy} onClick={() => !busy && onAgain()}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />}
        Try again
      </Button>
    </div>
  );
}
