import type { KitUpload } from "@/lib/examPackage";

type KeptFile = Pick<KitUpload, "file" | "turns" | "crop" | "strayMarks">;

/** The photo and signature last worked on for one exam, as they were chosen. */
export interface KitWork {
  examId: string;
  onAltRoute: boolean;
  photo?: KeptFile;
  signature?: KeptFile;
  /** All of it was downloaded: the next file for this exam may be another person's. */
  saved?: boolean;
}

/**
 * The Exam Kit asked again for a photo it had been given a minute before, and the phone's
 * Back threw both files away (30 Dec 2026). One exam, in memory only: closing or reloading
 * the tab forgets it. Unlike a file on its way to the next tool (lib/workflowHandoff.ts) it
 * doesn't hold the document, as nothing is lost that isn't still on the visitor's device.
 */
let work: KitWork | null = null;

export const kitWork = (): KitWork | null => work;

export function keepKitWork(next: KitWork | null): void {
  work = next;
}
