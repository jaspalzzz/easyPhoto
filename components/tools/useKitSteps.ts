"use client";

import * as React from "react";
import { useWhenIdle } from "@/lib/useWhenIdle";

type Steps = typeof import("./ExamPackageSteps");

let steps: Steps | null = null;
const load = async () => (steps = await import("./ExamPackageSteps"));

/**
 * The code of the steps after the exam list. Nobody sees them before choosing an exam, so
 * they come once the page is idle, and are asked for again by then if that failed.
 */
export function useKitSteps(wanted: boolean) {
  const [loaded, setLoaded] = React.useState<Steps | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);

  useWhenIdle(() => {
    load().catch((err: unknown) => console.warn("[exam-kit] could not preload the steps", err));
  });

  React.useEffect(() => {
    if (!wanted) return;
    let active = true;
    (steps ? Promise.resolve(steps) : load()).then(
      (m) => {
        if (active) setLoaded(m);
      },
      (err: unknown) => {
        console.error("[exam-kit] could not load the steps", err);
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [wanted, attempt]);

  return {
    steps: loaded,
    failed,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
  };
}
