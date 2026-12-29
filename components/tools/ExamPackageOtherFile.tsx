"use client";

import type { KitForm, KitKind } from "@/lib/examPackage";
import { formatKb } from "@/lib/utils";
import { KitArrived } from "./ExamPackageArrived";
import { saveKitFile } from "./ExamPackageDone";
import type { KitFileState } from "./useKitFile";

/** On the photo step, the signature that came along from another tool; and the reverse. */
export function KitOtherFile({ kind, form, file }: { kind: KitKind; form: KitForm; file: KitFileState }) {
  const { asset, busy, error } = file;
  if (!asset && !busy && !error) return null;
  const next = kind === "photo" ? "signature" : "photo";
  return (
    <KitArrived files={[asset?.blob]} busy={!!busy}>
      {/* Two lines on a phone when the file is ready, one for the button: the upload box below stays where it is. */}
      <p role="status" className="min-h-10 sm:min-h-0">
        {!asset && error
          ? error.text
          : asset && !busy
            ? `Your ${kind} is here. Now add your ${next}.`
            : busy}
      </p>
      <button
        type="button"
        aria-label={asset ? `Download ${kind} (${formatKb(asset.bytes)})` : undefined}
        disabled={(!asset && !error?.retry) || !!busy}
        onClick={() => (asset ? saveKitFile(form, asset) : error?.retry?.())}
        className="py-1 font-semibold text-brand underline underline-offset-2 disabled:invisible"
      >
        {asset ? `Download (${formatKb(asset.bytes)})` : error?.retry ? "Try again" : "Download"}
      </button>
    </KitArrived>
  );
}
