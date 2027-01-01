/**
 * Cross-tool image handoff for the workflow ("next step") feature.
 *
 * When a user clicks a "Continue editing →" card in Tool A, this module
 * stores the output blob in memory and Tool B reads it on mount — no
 * file re-upload required.
 *
 * Module-level singleton: the reference persists across Next.js client-side
 * navigations within the same browser tab.  It is NOT persisted to
 * localStorage/sessionStorage because blobs can be several MB and the size
 * limits are tight (5 MB total for the entire origin).
 */

import { keepDocumentWhile } from "@/lib/unsavedWork";

export interface WorkflowPayload {
  blob: Blob;
  /** Suggested filename for the receiving tool's file-info header. */
  filename: string;
  /** Prevents a photo from being mistaken for a signature (and vice versa). */
  kind: WorkflowAssetKind;
  /** Portal preset that the asset is being prepared for, when known. */
  examId?: string;
  /** Something besides the signature is left in it. In the small finished file it can't be told any more. */
  strayMarks?: boolean;
}

/** A photo with its signature under it: a tool that cuts photos to a shape would cut the signature off. */
export const MERGED_PHOTO_FILE = "photo-signature.jpg";

export type WorkflowAssetKind = "image" | "photo" | "signature" | "pdf";
export type WorkflowImageAssetKind = Exclude<WorkflowAssetKind, "pdf">;

/** Receiver contracts shared by every workflow-aware tool. */
export const WORKFLOW_GENERIC_IMAGE_KINDS = [
  "image",
  "photo",
  "signature",
] as const satisfies readonly WorkflowImageAssetKind[];
export const WORKFLOW_PHOTO_KINDS = [
  "photo",
] as const satisfies readonly WorkflowImageAssetKind[];
export const WORKFLOW_SIGNATURE_KINDS = [
  "signature",
] as const satisfies readonly WorkflowImageAssetKind[];
export const WORKFLOW_PDF_KINDS = [
  "pdf",
] as const satisfies readonly WorkflowAssetKind[];

export interface WorkflowPayloadOptions {
  kind: WorkflowAssetKind;
  examId?: string;
  strayMarks?: boolean;
  /** Keep photo/signature assets together for the Exam Application Kit. */
  rememberForExamKit?: boolean;
}

export interface ExamWorkflowDraft {
  examId?: string;
  photo?: WorkflowPayload;
  signature?: WorkflowPayload;
}

let pending: WorkflowPayload | null = null;
let examDraft: ExamWorkflowDraft | null = null;

// Both live only in this document, so a link must not load a fresh one while
// either is set (lib/unsavedWork.ts).
keepDocumentWhile(() => pending !== null || examDraft !== null);

/** Store an output blob so the next tool can auto-load it on mount. */
export function setWorkflowPayload(
  blob: Blob,
  filename: string,
  options: WorkflowPayloadOptions
): void {
  const payload: WorkflowPayload = {
    blob,
    filename,
    kind: options.kind,
    ...(options.examId ? { examId: options.examId } : {}),
    ...(options.strayMarks && { strayMarks: true }),
  };
  pending = payload;

  if (
    options.rememberForExamKit &&
    (options.kind === "photo" || options.kind === "signature")
  ) {
    const sameExamDraft =
      !!options.examId && examDraft?.examId === options.examId ? examDraft : null;
    examDraft = {
      ...(sameExamDraft ?? {}),
      ...(options.examId ? { examId: options.examId } : {}),
      [options.kind]: payload,
    };
  }
}

/**
 * Read and clear the pending payload.
 * Consume-once: a second call returns null so accidental double-mounts
 * (React strict mode) don't load the image twice.
 */
export function consumeWorkflowPayload<
  const AcceptedKinds extends readonly WorkflowAssetKind[],
>(
  acceptedKinds: AcceptedKinds
): (WorkflowPayload & { kind: AcceptedKinds[number] }) | null {
  const p = pending;
  pending = null;
  if (!p || !acceptedKinds.includes(p.kind)) return null;
  return p as WorkflowPayload & { kind: AcceptedKinds[number] };
}

/**
 * The kind of the pending payload, WITHOUT consuming it. Lets a container that
 * hosts several receivers (e.g. PortalResizer's photo and signature tabs) mount
 * the one that can accept it, instead of letting the wrong one discard it.
 */
export function peekWorkflowPayloadKind(): WorkflowAssetKind | null {
  return pending?.kind ?? null;
}

/** Clear a pending one-shot payload without offering it to a receiver. */
export function discardWorkflowPayload(): void {
  pending = null;
}

/** Read the current exam draft without clearing it between workflow steps. */
export function getExamWorkflowDraft(): ExamWorkflowDraft | null {
  return examDraft;
}

/** Clear only the longer-lived exam bundle; generic consume-once handoffs remain intact. */
export function clearExamWorkflowDraft(): void {
  examDraft = null;
}

/** The photo a visitor chose on one page, with the tool it was chosen for. */
interface PhotoOnPage {
  file: File;
  /** The address and what the tool takes: an exam page has a photo and a signature tool. */
  place: string;
}

let onPage: PhotoOnPage | null = null;
// Back after "Continue editing" opened an empty tool (30 Dec 2026). One photo, for
// one page, in memory only: closing or reloading the tab forgets it. It isn't work
// that would be lost, so it doesn't hold the document as `pending` does.
let left: PhotoOnPage | null = null;

const placeOf = (kinds: readonly WorkflowAssetKind[]) => `${window.location.pathname} ${kinds.join()}`;

/**
 * A tool says which photo it has open. A photo of the visitor's own choice ends the
 * offer of an earlier one, wherever that was; one handed over by a tool only here.
 * Returns the end of it, for the effect's clean-up.
 */
export function photoOnPage(file: File, kinds: readonly WorkflowAssetKind[], handedOver = false): () => void {
  const now = { file, place: placeOf(kinds) };
  onPage = now;
  if (!handedOver || left?.place === now.place) left = null;
  return () => {
    if (onPage === now) onPage = null;
  };
}

/** The visitor goes on to another tool: keep this page's photo in case they come back. */
export function keepPhotoForReturn(): void {
  if (onPage) left = onPage;
}

/** The photo this tool had open when the visitor went on to the next one. */
export function photoLeftHere(kinds: readonly WorkflowAssetKind[]): File | null {
  return left && left.place === placeOf(kinds) ? left.file : null;
}

/** For React.lazy. The upload box is right below, so without it nothing is lost. */
export const loadLastPhoto = () =>
  import("@/components/site/LastPhoto").catch((err: unknown) => {
    console.warn("[last-photo] could not load the offer", err);
    return { default: () => null };
  });
