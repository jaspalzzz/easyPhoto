"use client";

import * as React from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { SupportInline } from "@/components/site/SupportInline";
import { useGoOn } from "@/components/site/useGoOn";
import {
  keepPhotoForReturn,
  setWorkflowPayload,
  type WorkflowAssetKind,
} from "@/lib/workflowHandoff";
import { isDeindexed } from "@/lib/deindexed";

export interface NextStepDef {
  slug: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
}

interface Props {
  /**
   * Lazily produces the blob to hand off when the user clicks a step.
   * Called only on click — not eagerly — so tools don't encode twice.
   */
  getBlob: () => Promise<Blob>;
  /** Suggested filename displayed in the receiving tool's file-info bar. */
  filename: string;
  steps: NextStepDef[];
  /** Typed exam assets are also retained for the multi-file Exam Kit journey. */
  assetKind: WorkflowAssetKind;
  rememberForExamKit?: boolean;
  examId?: string;
  /** See WorkflowPayload.strayMarks. */
  strayMarks?: boolean;
  /** The file was made before the visitor's last change, so it must not go on. */
  outOfDate?: boolean;
}

export function WorkflowNextSteps({
  getBlob,
  filename,
  steps: allSteps,
  assetKind,
  rememberForExamKit,
  examId,
  strayMarks,
  outOfDate,
}: Props) {
  // Never send a visitor on to a tool that has been taken out of the index
  // (e.g. the PDF tools after the scanner): it is a page we no longer list.
  const steps = allSteps.filter((step) => !isDeindexed(`/tools/${step.slug}/`));
  const { goOn, failed } = useGoOn();
  const [loading, setLoading] = React.useState<string | null>(null);
  // The file can be made again while the next page is asked for.
  const latest = React.useRef({ getBlob, outOfDate });
  React.useEffect(() => {
    latest.current = { getBlob, outOfDate };
  });

  const handleStep = async (slug: string) => {
    if (loading) return;
    setLoading(slug);
    let left = false;
    try {
      left = await goOn(`/tools/${slug}/`, async () => {
        if (latest.current.outOfDate) return false;
        const blob = await latest.current.getBlob();
        setWorkflowPayload(blob, filename, {
          kind: assetKind,
          ...(rememberForExamKit && (assetKind === "photo" || assetKind === "signature")
            ? { rememberForExamKit: true }
            : {}),
          ...(examId ? { examId } : {}),
          strayMarks,
        });
        keepPhotoForReturn();
      });
    } catch (err) {
      console.error("[next-step] could not hand the file over", err);
    }
    if (!left) setLoading(null);
  };

  return (
    <>
      {/* Sits right under the tool's Download button: the tip offer stays here
          after a save for anyone who closed or missed the pop-up. */}
      <SupportInline className="mt-5" />
      {steps.length > 0 && (
      <div className="mt-5 border-t border-hairline pt-5">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-soft">
          Continue editing
        </p>
        <div className={`grid gap-2 ${steps.length >= 3 ? "sm:grid-cols-3" : steps.length === 2 ? "sm:grid-cols-2" : ""}`}>
          {steps.map((step) => {
            const busy = loading === step.slug;
            return (
              <button
                key={step.slug}
                onClick={() => handleStep(step.slug)}
                disabled={!!loading || outOfDate}
                className={`group flex items-start gap-3 rounded-lg border border-hairline bg-accent/40 px-3.5 py-3 text-left transition-colors hover:border-brand/25 hover:bg-accent disabled:opacity-60 ${outOfDate ? "disabled:cursor-not-allowed" : "disabled:cursor-wait"}`}
              >
                <span className="mt-0.5 shrink-0 text-brand">
                  {busy
                    ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                    : step.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold leading-snug text-ink">
                    {step.label}
                  </p>
                  <p className="mt-0.5 text-xs leading-snug text-ink-soft">
                    {step.hint}
                  </p>
                </div>
                <ArrowRight
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5"
                  strokeWidth={1.75}
                />
              </button>
            );
          })}
        </div>
        {failed && <div className="mt-3">{failed}</div>}
      </div>
      )}
    </>
  );
}
