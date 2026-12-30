"use client";

import * as React from "react";
import { useGoOn } from "@/components/site/useGoOn";
import {
  keepPhotoForReturn,
  setWorkflowPayload,
  type WorkflowAssetKind,
} from "@/lib/workflowHandoff";

/**
 * Carry a blob to another tool with NO re-upload, then navigate there. The
 * receiving tool (any ImageToolShell-based tool, or the PDF tools that consume
 * the payload) auto-loads it on mount.
 *
 * This is the lightweight primitive behind inline "fix this" actions — verdict
 * tools route a failed check straight to the tool that resolves it, handing
 * over the exact file the user just checked. `href` is a full route, e.g.
 * "/tools/resize-kb/". The second value is shown when that page can't be reached; for `carried` see useGoOn.
 */
export function useWorkflowHandoff(kind: WorkflowAssetKind, carried: unknown) {
  const { goOn, note } = useGoOn(carried);
  const handoff = React.useCallback(
    (blob: Blob, filename: string, href: string) =>
      void goOn(href, () => {
        setWorkflowPayload(blob, filename, { kind });
        keepPhotoForReturn();
      }),
    [kind, goOn]
  );
  return [handoff, note] as const;
}
