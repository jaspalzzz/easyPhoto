"use client";

import * as React from "react";
import { ScanProgress, type ScanStep } from "@/components/site/ScanProgress";
import { cutoutStage, onCutoutStage, type CutoutStage } from "@/lib/cutoutDownload";

/** What the visitor reads while the cut-out software downloads; null when it doesn't. */
function downloadWords(stage: CutoutStage): string | null {
  if (stage.at !== "downloading") return null;
  const done = stage.totalMb ? `${stage.receivedMb} of ${stage.totalMb} MB` : `${stage.receivedMb} MB so far`;
  return stage.slow
    ? `Still downloading the cut-out software: ${done}. Please keep this page open. Your next photo won't need this.`
    : `Downloading the cut-out software: ${done}. Your next photo won't need this.`;
}

function useCutoutStage(): CutoutStage {
  return React.useSyncExternalStore(onCutoutStage, cutoutStage, cutoutStage);
}

/** One line for a tool that shows its progress in its own way. Nothing when nothing is downloading. */
export function CutoutDownloadNote() {
  const words = downloadWords(useCutoutStage());
  return words && <p>{words}</p>;
}

/** The same words inside a tool's own line; `children` while nothing is downloading. */
export function CutoutDownloadWords({ children }: { children: React.ReactNode }) {
  return <>{downloadWords(useCutoutStage()) ?? children}</>;
}

/** The wait for a cut-out, with the size and progress of the first download. */
export function CutoutProgress({
  label,
  thumbnailUrl,
  steps,
  activeKey,
  cuttingOut = true,
}: {
  label: string;
  thumbnailUrl?: string | null;
  steps?: ScanStep[];
  activeKey?: string;
  /** False while the tool is busy with something else, such as finding the face. */
  cuttingOut?: boolean;
}) {
  const stage = useCutoutStage();
  const hint =
    downloadWords(stage) ??
    (stage.at === "start"
      ? "Your first photo here also downloads the cut-out software. After that it is quicker."
      : cuttingOut
        ? "Cutting out your photo now."
        : undefined);
  return <ScanProgress label={label} hint={hint} thumbnailUrl={thumbnailUrl} steps={steps} activeKey={activeKey} />;
}
