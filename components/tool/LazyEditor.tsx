"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import type { Editor } from "./Editor";

type EditorComponent = typeof Editor;

/** Fetches the crop box's code ahead of the tap that opens it. */
export function preloadEditor() {
  import("./Editor").catch((err: unknown) => {
    // Opening the box tries again, and reports it.
    console.warn("[maker] could not preload the crop box", err);
  });
}

/**
 * The crop box, loaded when it opens: few visitors need it. The space is held from the
 * tap, so a slow load doesn't move the page. If it can't load, `onFailed` is called.
 */
export function LazyEditor({ onFailed, ...props }: React.ComponentProps<EditorComponent> & { onFailed: () => void }) {
  const [Loaded, setLoaded] = React.useState<EditorComponent | null>(null);
  const failed = React.useRef(onFailed);
  React.useEffect(() => {
    failed.current = onFailed;
  });
  React.useEffect(() => {
    let active = true;
    import("./Editor")
      .then((m) => {
        if (active) setLoaded(() => m.Editor);
      })
      .catch((err: unknown) => {
        console.error("[maker] could not load the crop box", err);
        if (active) failed.current();
      });
    return () => {
      active = false;
    };
  }, []);

  if (Loaded) return <Loaded {...props} />;
  return (
    <p role="status" className="flex min-h-[calc(min(380px,52vh)+6.5rem)] items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> Opening the crop box…
    </p>
  );
}
