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
      <p role="status">
        {!asset && error
          ? error.text
          : asset && !busy
            ? `Your ${kind} is here (${formatKb(asset.bytes)}). Now add your ${next}.`
            : busy}
      </p>
      <button
        type="button"
        disabled={!asset || !!busy}
        onClick={() => asset && saveKitFile(form, asset)}
        className="py-1 font-semibold text-brand underline underline-offset-2 disabled:invisible"
      >
        Download {kind}
      </button>
    </KitArrived>
  );
}
