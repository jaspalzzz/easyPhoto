"use client";

import * as React from "react";
import { deviceClass, track } from "@/lib/analytics";
import type { KitAsset, KitFile, KitForm, KitKind, KitUpload } from "@/lib/examPackage";
import type { CropRect } from "@/lib/faceCoverage";
import { UNREADABLE_PICTURE } from "@/lib/imageType";
import { CONNECTION_LOST, isConnectionError } from "@/lib/loadError";
import { nextPaint } from "@/lib/nextPaint";
import { signatureErrorMessage } from "@/lib/signatureErrors";
import { nextTurn } from "@/lib/turnImage";

function errorText(kind: KitKind, err: unknown): string {
  if (isConnectionError(err)) return CONNECTION_LOST;
  if (err instanceof Error && err.name === "KitFileError") return err.message;
  return kind === "photo" ? UNREADABLE_PICTURE : signatureErrorMessage(err);
}

/**
 * The Exam Kit's photo or signature: the finished file, and the work on the next one.
 * Only the newest work counts. A photo still being made when the visitor went back for
 * another exam used to arrive there, under the new exam's name (30 Dec 2026).
 */
export function useKitFile(kind: KitKind) {
  const [asset, setAsset] = React.useState<KitAsset | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<{ text: string; retry?: () => void } | null>(null);
  const work = React.useRef<AbortController | null>(null);
  /** What is being made, or else what the file shown was made from. */
  const wanted = React.useRef<{ form: KitForm; upload: KitUpload } | null>(null);
  const shown = React.useRef<KitAsset | null>(null);
  const shownFrom = React.useRef<typeof wanted.current>(null);

  const show = React.useCallback((next: KitAsset | null) => {
    if (shown.current && shown.current.url !== next?.url) URL.revokeObjectURL(shown.current.url);
    shown.current = next;
    setAsset(next);
  }, []);

  const clear = React.useCallback(() => {
    work.current?.abort();
    wanted.current = shownFrom.current = null;
    show(null);
    setBusy(null);
    setError(null);
  }, [show]);

  React.useEffect(
    () => () => {
      work.current?.abort();
      if (shown.current) URL.revokeObjectURL(shown.current.url);
    },
    [],
  );

  /** The file, when it was made and is the one shown. */
  const make = React.useCallback(
    async (form: KitForm, upload: KitUpload): Promise<KitFile | null> => {
      work.current?.abort();
      const { signal } = (work.current = new AbortController());
      wanted.current = { form, upload };
      setBusy(kind === "photo" ? "Opening your photo…" : "Opening your signature…");
      setError(null);
      try {
        const { makeKitFile } = await import("@/lib/examPackageMake");
        await nextPaint();
        if (signal.aborted) return null;
        const made = await makeKitFile(kind, form, upload, {
          signal,
          say: (stage) => {
            if (!signal.aborted) setBusy(stage);
          },
          onLateFace: (found) => {
            if (shown.current) show({ ...shown.current, ...found });
          },
        });
        if (signal.aborted) return null;
        wanted.current = shownFrom.current = { form, upload: made.from };
        show({ ...made, url: URL.createObjectURL(made.blob) });
        return made;
      } catch (err) {
        if (signal.aborted) return null;
        console.error(err);
        // The file on the screen is still the one before: a turn goes on from that.
        wanted.current = shownFrom.current;
        const lost = isConnectionError(err);
        setError({ text: errorText(kind, err), retry: lost ? () => void make(form, upload) : undefined });
        track({
          name: "tool_failure",
          tool: "exam-package",
          device: deviceClass(),
          reason: lost ? "load-error" : `${kind}-error`,
        });
        return null;
      } finally {
        if (!signal.aborted) setBusy(null);
      }
    },
    [kind, show],
  );

  const again = (change: Pick<KitUpload, "crop"> & Partial<KitUpload>) => {
    if (wanted.current) void make(wanted.current.form, { ...wanted.current.upload, ...change });
  };

  return {
    asset,
    busy,
    error,
    make,
    clear,
    /** Makes it again, a quarter further round. A crop belonged to the old way up. */
    turn: () => again({ turns: nextTurn(wanted.current?.upload.turns ?? 0), crop: null }),
    recrop: (crop: CropRect) => again({ crop }),
    /** What to make the same file from for another form. */
    upload: () => wanted.current?.upload ?? null,
  };
}

export type KitFileState = ReturnType<typeof useKitFile>;
