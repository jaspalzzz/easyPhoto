"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, AlertTriangle, XCircle, Loader2, ArrowRight, FileImage, Share2 } from "lucide-react";
import { Uploader } from "@/components/tool/Uploader";
import { useShowOnce } from "@/components/tool/useShowOnce";
import { useGoOn } from "@/components/site/useGoOn";
import { ToolLimitationsNotice } from "@/components/site/ToolLimitationsNotice";
import { allPortalSpecs, examPagePath, EXAM_KIT_PATH, getPortalSpec } from "@/lib/specRegistry";
import {
  checkCompliance,
  overallVerdict,
  readinessScore,
  type ComplianceReport,
  type DocKind,
  type FileFacts,
} from "@/lib/compliance";
import { buildComplianceCard } from "@/lib/complianceCard";
import type { PhotoCheck } from "@/lib/photoCheck";
import { realImageType, UNREADABLE_PICTURE } from "@/lib/imageType";
import { downloadBlob } from "@/lib/download";
import { track, deviceClass } from "@/lib/analytics";
import { consumeWorkflowPayload, keepPhotoForReturn, setWorkflowPayload, WORKFLOW_GENERIC_IMAGE_KINDS } from "@/lib/workflowHandoff";

const SPECS = allPortalSpecs();

/** Rows that fit on the shared picture (lib/complianceCard.ts). */
const CARD_ROWS = 4;

const FIX_BUTTON =
  "inline-flex items-center gap-1 rounded-md bg-cta px-3.5 py-2 text-sm font-semibold text-cta-foreground transition-colors hover:bg-[hsl(22_89%_46%)]";

const PHONE_ROW = "max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1";
const PHONE_LABEL = "eyebrow block max-sm:w-[6.5rem] sm:mb-1";

type Verdict = ComplianceReport["verdict"];

/** Shown when the code that looks at the photo could not be loaded: no silent green result. */
const PHOTO_NOT_LOOKED: PhotoCheck = {
  label: "Photo",
  status: "warn",
  detail: "The face and background were not checked, because that part of the tool couldn't load.",
  fix: "Check your connection, then choose the photo again.",
};

/** The same for a HEIC photo that can't be opened here: only the file itself was checked. */
const HEIC_NOT_LOOKED: PhotoCheck = {
  label: "Photo",
  status: "warn",
  detail: "The face and background were not checked, because this HEIC photo can't be opened here.",
  fix: "Save it as JPG, then check that file.",
};

/** The picture, also from a HEIC photo this browser can't open by itself. */
async function openPicture(file: File, heic: boolean): Promise<ImageBitmap | null> {
  const direct = await createImageBitmap(file).catch(() => null);
  if (direct || !heic) return direct;
  try {
    const { ensureDecodable } = await import("@/lib/heic");
    return await createImageBitmap(await ensureDecodable(file));
  } catch (e) {
    console.warn("[compliance-checker] could not open the HEIC photo", e);
    return null;
  }
}

const STATUS_ICON = {
  pass: <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" strokeWidth={2} />,
  warn: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" strokeWidth={2} />,
  fail: <XCircle className="h-4 w-4 shrink-0 text-red-600" strokeWidth={2} />,
} as const;

const VERDICT = {
  pass: { cls: "border-green-200 bg-green-50 text-green-800 dark:border-green-800/50 dark:bg-green-900/20 dark:text-green-300", text: "No measurable issues detected" },
  warn: { cls: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/50 dark:bg-amber-900/20 dark:text-amber-300", text: "Review these measurements before submitting" },
  fail: { cls: "border-red-200 bg-red-50 text-red-700 dark:border-red-800/50 dark:bg-red-900/20 dark:text-red-300", text: "Measurable issues detected — review below" },
} as const;

export function ComplianceCheckerTool() {
  const [examId, setExamId] = React.useState((SPECS.find((s) => !s.noPhotoUpload) ?? SPECS[0]).id);
  const [kind, setKind] = React.useState<DocKind>("photo");
  const [busy, setBusy] = React.useState(false);
  const [report, setReport] = React.useState<ComplianceReport | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [sharing, setSharing] = React.useState(false);
  const [photoChecks, setPhotoChecks] = React.useState<PhotoCheck[] | null>(null);
  // Retain the checked file so a fix routes WITH the photo — no re-upload.
  const [sourceFile, setSourceFile] = React.useState<File | null>(null);
  const { goOn, note: goOnNote } = useGoOn(report);
  const tool = React.useRef<HTMLDivElement>(null);
  const [pickedAt, setPickedAt] = React.useState(0);
  const showResult = useShowOnce(tool, pickedAt);
  // The answer stands far below a full-size upload box, and nothing on the first screen of a
  // phone said that a file carried over from another tool had arrived.
  React.useEffect(() => {
    if (report || error) showResult();
  }, [report, error, showResult]);

  React.useEffect(() => {
    track({ name: "tool_view", tool: "compliance-checker" });
  }, []);

  const spec = getPortalSpec(examId);
  const examPage = spec ? examPagePath(spec.id) : null;
  const noSig = kind === "signature" && spec && spec.sigLimitKb == null;
  // SSC, RRB and UP Police take the photo live: there is no file to judge.
  const livePhoto = kind === "photo" && !!spec?.noPhotoUpload;

  // Latest-request guard: a check is async (decode, then face analysis), so an
  // earlier, slower check — e.g. before the user changed the exam or uploaded
  // another file — can finish after a newer one. Only the latest run may set
  // state; superseded runs drop their results.
  const checkRunRef = React.useRef(0);

  // Exam and document kind are explicit parameters (not read from state) so a
  // handed-over file can be checked in the same tick its exam/kind are set.
  const runCheck = async (file: File, spec: ReturnType<typeof getPortalSpec>, kind: DocKind) => {
    if (!spec) return;
    const runId = ++checkRunRef.current;
    const isLatest = () => runId === checkRunRef.current;
    setError(null);
    setReport(null);
    setPhotoChecks(null);
    setSourceFile(file);
    // An exam with no separate signature upload, or whose photo is taken live,
    // has nothing to check the file against — the UI shows that instead of a verdict. Keep the
    // file (so another exam re-checks it); taking a run id above already
    // discards any check still in flight.
    if (kind === "signature" ? spec.sigLimitKb == null : spec.noPhotoUpload) {
      setBusy(false);
      return;
    }
    setBusy(true);
    track({ name: "tool_start", tool: "compliance-checker", device: deviceClass() });
    const realType = await realImageType(file).catch(() => null);
    const bmp = await openPicture(file, realType === "image/heic");
    try {
      if (!isLatest()) return;
      let width: number | null = null;
      let height: number | null = null;
      // A HEIC photo is fine but many browsers can't open it. Anything else
      // that won't open is broken, or isn't a picture: a score would mislead.
      if (!bmp && realType !== "image/heic") {
        setError(UNREADABLE_PICTURE);
        track({ name: "tool_failure", tool: "compliance-checker", device: deviceClass(), reason: "decode" });
        return;
      }
      if (bmp) {
        width = bmp.width;
        height = bmp.height;
      }
      const type = realType ?? (file.type || file.name.split(".").pop() || "").toLowerCase();
      const facts: FileFacts = { bytes: file.size, width, height, type };
      const rep = checkCompliance(facts, spec, kind);
      setReport(rep);

      // Automated photo-quality analysis (face geometry + background/lighting). Photo
      // only; runs on a downscaled copy to keep mobile memory low.
      if (kind === "photo" && !bmp) setPhotoChecks([HEIC_NOT_LOOKED]);
      if (kind === "photo" && bmp) {
        try {
          const cap = 1024;
          const s = Math.min(1, cap / Math.max(bmp.width, bmp.height));
          const cw = Math.max(1, Math.round(bmp.width * s));
          const ch = Math.max(1, Math.round(bmp.height * s));
          const ac = document.createElement("canvas");
          ac.width = cw;
          ac.height = ch;
          ac.getContext("2d")?.drawImage(bmp, 0, 0, cw, ch);
          const { checkPhotoQuality } = await import("@/lib/photoCheck");
          const quality = await checkPhotoQuality(ac, { width: cw, height: ch }, {
            background: spec.photoBackground,
            nameStrip: spec.requiresNameDate,
            faceCoverage: spec.faceCoverage,
          });
          if (!isLatest()) return;
          setPhotoChecks(quality);
        } catch (e) {
          console.warn("[compliance-checker] could not look at the photo", e);
          if (!isLatest()) return;
          setPhotoChecks([PHOTO_NOT_LOOKED]);
        }
      }
      track({ name: "tool_success", tool: "compliance-checker", device: deviceClass() });
    } catch {
      if (!isLatest()) return;
      setError(UNREADABLE_PICTURE);
      track({ name: "tool_failure", tool: "compliance-checker", device: deviceClass(), reason: "decode" });
    } finally {
      bmp?.close?.(); // release the bitmap's memory once all analysis is done
      if (isLatest()) setBusy(false);
    }
  };

  const onFile = (file: File) => {
    setPickedAt(performance.now());
    return runCheck(file, spec, kind);
  };

  /** To the tool that makes the file right, with the file and the exam. */
  const fixFile = () => {
    if (!sourceFile || !spec) return;
    void goOn(examPage ? `${examPage}#resizer` : EXAM_KIT_PATH, () =>
      setWorkflowPayload(sourceFile, sourceFile.name, {
        kind,
        examId: spec.id,
        // The kit offers every exam listed here, and reads its files from its own draft.
        rememberForExamKit: !examPage,
      }),
    );
  };

  /** To the tool that puts one failed check right, with the photo. */
  const carryTo = (href: string) => {
    if (!sourceFile) return;
    void goOn(href, () => {
      setWorkflowPayload(sourceFile, sourceFile.name, { kind });
      keepPhotoForReturn();
    });
  };

  /** Photo with Name & Date opens at this exam's size, and leads on to the Exam Kit. */
  const addNameDate = () => {
    if (!sourceFile || !spec) return;
    void goOn("/tools/photo-with-name-date/", () =>
      setWorkflowPayload(sourceFile, sourceFile.name, { kind: "photo", examId: spec.id, rememberForExamKit: true }),
    );
  };

  const pickKind = (next: DocKind) => {
    setKind(next);
    setReport(null);
    // The photo of an exam that takes none is no signature: ask for a new file.
    if (sourceFile && !livePhoto) void runCheck(sourceFile, spec, next);
  };

  // Check a photo handed over by another tool's "Run a photo pre-check" step,
  // so the user never has to re-upload the file they just made.
  React.useEffect(() => {
    const payload = consumeWorkflowPayload(WORKFLOW_GENERIC_IMAGE_KINDS);
    if (!payload) return;
    const incomingKind: DocKind = payload.kind === "signature" ? "signature" : "photo";
    const incomingSpec = (payload.examId && getPortalSpec(payload.examId)) || getPortalSpec(examId);
    if (incomingSpec) setExamId(incomingSpec.id);
    setKind(incomingKind);
    const file = new File([payload.blob], payload.filename, { type: payload.blob.type });
    setPickedAt(performance.now());
    void runCheck(file, incomingSpec, incomingKind);
    // Mount-only: consume-once handoff.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const verdict: Verdict | null = report ? overallVerdict(report.verdict, photoChecks) : null;

  const shareResult = async () => {
    if (!report || !spec || !verdict) return;
    setSharing(true);
    try {
      const examName = spec.name.split(" (")[0];
      // The card has room for a few rows: the ones behind the verdict come first.
      const order = { fail: 0, warn: 1, pass: 2 };
      const checks = [...report.checks, ...(photoChecks ?? [])]
        .sort((a, b) => order[a.status] - order[b.status])
        .slice(0, CARD_ROWS);
      const blob = await buildComplianceCard({ examName, kind, report: { checks, verdict } });
      const file = new File([blob], `easyphoto-${spec.id}-${kind}-check.png`, {
        type: "image/png",
      });
      const shareData: ShareData = {
        title: "easyPhoto pre-submission photo check",
        text: `I reviewed my ${examName} ${kind} measurements at easyphoto.in`,
      };
      // Prefer native share-with-image where supported (mobile); else download.
      if (
        typeof navigator !== "undefined" &&
        navigator.canShare?.({ files: [file] })
      ) {
        await navigator.share({ ...shareData, files: [file] });
        track({ name: "compliance_share", tool: "compliance-checker", method: "native" });
      } else {
        downloadBlob(blob, file.name, "compliance-checker");
        track({ name: "compliance_share", tool: "compliance-checker", method: "download" });
      }
    } catch {
      // User cancelled the share sheet, or an error — no-op (non-blocking).
    } finally {
      setSharing(false);
    }
  };

  const pickAnother = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void onFile(file);
  };

  return (
    <div ref={tool} className="scroll-mt-20 space-y-5">
      {/* On a phone the names stand beside their controls: above them, they pushed the upload
          button under the ad at the bottom of the screen (30 Dec 2026). */}
      <div className="flex flex-wrap items-end gap-4 max-sm:gap-2">
        <div className={`${PHONE_ROW} max-sm:w-full text-sm`}>
          <label htmlFor="compliance-exam-select" className={PHONE_LABEL}>
            Exam / form
          </label>
          <select
            id="compliance-exam-select"
            value={examId}
            onChange={(e) => {
              setExamId(e.target.value);
              setReport(null);
              // Re-check the loaded file against the new exam — a handed-over
              // photo must not need re-uploading just to change the exam.
              if (sourceFile) void runCheck(sourceFile, getPortalSpec(e.target.value), kind);
            }}
            className="h-10 rounded-md border border-hairline-strong bg-background px-3 text-sm max-sm:min-w-0 max-sm:flex-1 max-sm:basis-44"
          >
            {SPECS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name.split(" (")[0]}
              </option>
            ))}
          </select>
        </div>
        <div className={PHONE_ROW}>
          <span className={PHONE_LABEL}>Document</span>
          <div className="flex gap-1.5">
            {(["photo", "signature"] as DocKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => pickKind(k)}
                className={`rounded-md border px-3 py-2 text-sm font-medium capitalize transition-colors ${
                  kind === k
                    ? "border-brand bg-brand-soft/40 text-brand"
                    : "border-hairline-strong hover:bg-accent/40"
                }`}
              >
                {k}
              </button>
            ))}
          </div>
        </div>
      </div>

      {noSig ? (
        <p className="rounded-md border border-hairline bg-paper p-3 text-sm text-muted-foreground">
          This form doesn&apos;t specify a separate signature upload. Pick another exam or check the photo.
        </p>
      ) : livePhoto ? (
        <div className="space-y-3 rounded-md border border-hairline bg-paper p-3 text-sm text-muted-foreground">
          <p>This form takes your photo live, so there is no photo file to check or upload.</p>
          <button type="button" onClick={() => pickKind("signature")} className={FIX_BUTTON}>
            Check my signature
          </button>
        </div>
      ) : sourceFile && !error ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-hairline bg-paper p-3 text-sm">
          <FileImage className="h-5 w-5 shrink-0 text-ink-soft" strokeWidth={1.75} aria-hidden="true" />
          <span className="min-w-24 flex-1 truncate font-medium text-foreground">{sourceFile.name}</span>
          <label className="cursor-pointer rounded-md border border-hairline-strong bg-card px-3 py-2 font-medium text-foreground transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-accent/50">
            Check another file
            <input type="file" accept="image/*,.heic,.heif" className="sr-only" onChange={pickAnother} />
          </label>
        </div>
      ) : (
        <Uploader
          onFile={onFile}
          disabled={busy}
          title="Drop the file you plan to upload, or click to browse"
          hint="Use the exact photo or signature file, after any resizing"
        />
      )}

      {busy && !report && (
        <p role="status" className="flex items-center gap-2 text-sm text-ink-soft">
          <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> Checking…
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800/50 dark:bg-red-900/20 dark:text-red-300">{error}</p>
      )}

      {report && verdict && (() => {
        const all = [...report.checks, ...(photoChecks ?? [])];
        // Resizing fixes file-fact failures (size/dimensions/format), so this keys off the file
        // verdict, which no longer changes while the photo itself is looked at.
        const resize = report.verdict !== "pass";
        // UPSC and NTA refuse a face that is too small, and their page crops closer.
        const canFix = !!spec && (resize || (!!spec.faceCoverage && all.some((c) => "cropCloser" in c)));
        return (
        <div className="space-y-4">
          {/* No score before the photo itself has been looked at: a green 100 that turns
              into 60 a moment later would be read as the answer. */}
          <div role="status" className={`grid min-h-[5.5rem] items-center rounded-lg border p-4 [&>*]:[grid-area:1/1] ${busy ? "border-hairline bg-paper text-ink-soft" : VERDICT[verdict].cls}`}>
            {busy && (
              <p className="flex items-center gap-2 text-sm font-medium">
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> Looking at the photo…
              </p>
            )}
            {/* Its place is kept while it waits, so the button below stays under the finger. */}
            {(!busy || canFix) && (
              <div className={`flex flex-wrap items-center gap-4 ${busy ? "invisible" : ""}`}>
                <div className="shrink-0 text-center">
                  <div className="text-3xl font-bold leading-none">
                    {readinessScore(all)}
                    <span className="text-base font-semibold opacity-70">/100</span>
                  </div>
                  <div className="mt-1 text-xs font-semibold uppercase tracking-wide opacity-70">
                    Readiness
                  </div>
                </div>
                {/* Beside the number, or under it when the letters are large. */}
                <div className="min-w-0 flex-1 basis-36">
                  <p className="text-sm font-semibold">{VERDICT[verdict].text}</p>
                  <p className="mt-0.5 text-xs opacity-80">
                    {verdict === "pass"
                      ? `Based on the ${all.length} checks below.`
                      : "Each ⚠ takes off 10 points and each ✗ takes off 40. Fix them before you upload."}
                  </p>
                </div>
              </div>
            )}
          </div>
          {canFix && (
            // An exam without its own page goes to the Exam Application Kit,
            // which offers every exam listed here.
            <button type="button" onClick={fixFile} className={FIX_BUTTON}>
              {examPage ? <>Fix it — {resize ? "resize" : "crop closer"} for {spec.name.split(" (")[0]}</> : "Fix it in the Exam Kit"}{" "}
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          {goOnNote}
          <ul className="space-y-2.5">
            {report.checks.map((c) => (
              <li key={c.label} className="flex items-start gap-2.5 text-sm">
                {STATUS_ICON[c.status]}
                <span>
                  <span className="font-medium text-foreground">{c.label}: </span>
                  <span className="text-muted-foreground">{c.detail}</span>
                </span>
              </li>
            ))}
          </ul>

          {report.note && <p className="text-sm text-muted-foreground">{report.note}</p>}

          {kind === "photo" && spec?.requiresNameDate && (
            <p className="text-sm text-muted-foreground">
              This form also needs your name and the photo date printed on the photo. We can&apos;t check that here.{" "}
              <button type="button" onClick={addNameDate} className="py-1 text-brand underline underline-offset-2">
                Add name and date
              </button>
            </p>
          )}

          {/* Automated photo-quality analysis — face geometry + background/lighting,
              each with a concrete fix. Photo only. */}
          {photoChecks && photoChecks.length > 0 && (
            <div className="space-y-2.5 rounded-lg border border-hairline bg-paper p-4">
              <p className="eyebrow text-ink-soft">Automated photo checks</p>
              {photoChecks.map((c) => (
                <div key={c.label} className="flex items-start gap-2.5 text-sm">
                  {STATUS_ICON[c.status]}
                  <span>
                    <span className="font-medium text-foreground">{c.label}: </span>
                    <span className="text-muted-foreground">{c.detail}</span>
                    {c.fix && c.status !== "pass" && (
                      <span className="mt-0.5 block text-xs text-brand">
                        →{" "}
                        {c.href && sourceFile ? (
                          // Carry the checked photo straight into the fix tool.
                          <button
                            type="button"
                            onClick={() => carryTo(c.href!)}
                            className="underline underline-offset-2"
                          >
                            {c.fix}
                          </button>
                        ) : c.href ? (
                          <Link href={c.href} className="underline underline-offset-2">
                            {c.fix}
                          </Link>
                        ) : (
                          c.fix
                        )}
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}
          {busy ? (
            // The photo checks come here seconds later. The buttons under them wait, and the place
            // is kept: they went off the screen under a finger (31 Dec 2026).
            <div aria-hidden="true" className="min-h-[26rem]" />
          ) : (
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                onClick={shareResult}
                disabled={sharing}
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline-strong bg-card px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent/50 disabled:opacity-60"
              >
                {sharing ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                ) : (
                  <Share2 className="h-4 w-4" strokeWidth={1.75} />
                )}
                Save / share result
              </button>
              {examPage && (
                <Link
                  href={examPage}
                  className="rounded-md border border-hairline-strong bg-card px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent/50"
                >
                  See the full spec
                </Link>
              )}
            </div>
          )}
          <ToolLimitationsNotice
            canCheck={kind === "photo"
              ? [
                  "File size, dimensions, and format against the selected listing",
                  "Whether the background beside the head looks plain and light",
                  "Approximate face position, framing, and lighting",
                  "A nearly black face, strong blur, and dark glasses",
                ]
              : [
                  "File size, dimensions, and format against the selected listing",
                  "Whether the image corners appear light and plain",
                ]}
            cannotCheck={kind === "photo"
              ? [
                  "If it is really you, how old the photo is, your expression, closed eyes, or light shining on glasses",
                  "Requirements that are not encoded in the selected listing",
                  "The portal or reviewing authority’s final decision",
                ]
              : [
                  "Whose signature is shown or whether it is current",
                  "Requirements that are not encoded in the selected listing",
                  "The portal or reviewing authority’s final decision",
                ]}
          />
        </div>
        );
      })()}
    </div>
  );
}
