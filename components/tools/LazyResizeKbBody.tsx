"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWhenIdle } from "@/lib/useWhenIdle";
import type { ResizeKbBodyProps } from "./ResizeKbBody";

/**
 * Everything the KB resizer shows after a photo is chosen (about 12 KB
 * gzipped) used to load with the page on every exam page, where most of it is
 * never seen. It loads once the page is idle instead, so it is normally ready
 * before anyone has picked a photo.
 */
type Body = typeof import("./ResizeKbBody").ResizeKbBody;

let body: Body | null = null;
let loading: Promise<Body> | null = null;

/** One load at a time; a failed one can be tried again. */
function loadBody(): Promise<Body> {
  loading ??= import("./ResizeKbBody").then(
    (m) => (body = m.ResizeKbBody),
    (err: unknown) => {
      loading = null;
      throw err;
    },
  );
  return loading;
}

export async function preloadResizeKbBody(): Promise<void> {
  try {
    await loadBody();
  } catch (err) {
    // Choosing a photo tries again, and reports it.
    console.warn("[resize-kb] could not preload the photo tool", err);
  }
}

export function useIdleResizeKbBodyPreload(): void {
  useWhenIdle(() => void preloadResizeKbBody());
}

export function LazyResizeKbBody(props: ResizeKbBodyProps) {
  const [Loaded, setLoaded] = React.useState<Body | null>(() => body);
  const [failed, setFailed] = React.useState(false);
  const mounted = React.useRef(true);

  const load = React.useCallback(() => {
    setFailed(false);
    loadBody().then(
      (loaded) => {
        if (mounted.current) setLoaded(() => loaded);
      },
      (err: unknown) => {
        console.error("[resize-kb] could not load the photo tool", err);
        if (mounted.current) setFailed(true);
      },
    );
  }, []);

  React.useEffect(() => {
    mounted.current = true;
    // A preload can finish after the first render read `body` and before
    // this ran, so check again here rather than trust the first render.
    if (body) setLoaded(() => body);
    else load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  if (Loaded) return <Loaded {...props} />;
  return (
    <div className="flex min-h-[26rem] flex-col items-center justify-center gap-3 text-sm">
      {failed ? (
        <>
          <p role="alert" className="text-red-700 dark:text-red-300">
            The photo tool couldn&apos;t open. Check your connection and try again.
          </p>
          <Button variant="outline" onClick={load}>
            Try again
          </Button>
        </>
      ) : (
        <p role="status" className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> Opening your photo…
        </p>
      )}
    </div>
  );
}
