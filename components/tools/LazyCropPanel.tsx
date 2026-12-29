"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import type { PhotoCropPanel } from "./PhotoCropPanel";
import { CROP_H } from "./cropHeight";

type Panel = typeof PhotoCropPanel;

/** Fetches the crop box's code ahead of the tap that opens it. */
export function preloadCropPanel() {
  import("./PhotoCropPanel").catch((err: unknown) => {
    // Opening the box tries again, and reports it.
    console.warn("[crop] could not preload the crop box", err);
  });
}

/**
 * The crop box, loaded when it opens. The space is held from the tap, so a
 * slow load doesn't move the page. If it can't load, `onFailed` is called.
 */
export function LazyCropPanel({ onFailed, ...props }: React.ComponentProps<Panel> & { onFailed: () => void }) {
  const [Loaded, setLoaded] = React.useState<Panel | null>(null);
  const failed = React.useRef(onFailed);
  React.useEffect(() => {
    failed.current = onFailed;
  });
  React.useEffect(() => {
    let active = true;
    import("./PhotoCropPanel")
      .then((m) => {
        if (active) setLoaded(() => m.PhotoCropPanel);
      })
      .catch((err: unknown) => {
        console.error("[crop] could not load the crop box", err);
        if (active) failed.current();
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className={`${CROP_H} min-h-[calc(var(--crop-h)+10.5rem)]`}>
      {Loaded ? (
        <Loaded {...props} />
      ) : (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> Opening the crop box…
        </p>
      )}
    </div>
  );
}
