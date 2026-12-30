"use client";

import * as React from "react";
import type { WorkflowNextSteps as Steps } from "@/components/site/WorkflowNextSteps";

const Loaded = React.lazy(async () => {
  try {
    return { default: (await import("@/components/site/WorkflowNextSteps")).WorkflowNextSteps };
  } catch (error) {
    // The connection dropped: the file above can still be saved.
    console.error("[next-step] could not load the next steps", error);
    return { default: () => <></> };
  }
});

/** Shown only with a finished file, so the exam pages don't pay for it on their first load. */
export function WorkflowNextSteps(props: React.ComponentProps<typeof Steps>) {
  return (
    <React.Suspense fallback={null}>
      <Loaded {...props} />
    </React.Suspense>
  );
}
