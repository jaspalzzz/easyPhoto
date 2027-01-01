"use client";

import * as React from "react";
import { AdSlot } from "@/components/site/AdSlot";
import { Check, ArrowRight, ChevronLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardContent, ToolCard } from "@/components/ui/card";
import { ToolIconTile } from "@/components/site/ToolIcon";
import { useGoOn } from "@/components/site/useGoOn";
import { PORTAL_PRESETS, PORTAL_KEYS, type PortalSpec } from "@/lib/portalPresets";
import {
  formatIsoDate,
  specProvenance,
  portalCategory,
  photoDimsPx,
  PORTAL_CATEGORY_LABEL,
  type PortalCategory,
} from "@/lib/specRegistry";
import { findExams } from "@/lib/examSearch";
import { forgetLastExam, lastExam } from "@/lib/lastExam";
import {
  hasNameDate,
  kitForm,
  maybeSideways,
  photoKbText,
  photoNeedsLook,
  photoShape,
  sigKbText,
  type KitForm,
  type KitKind,
  type KitUpload,
} from "@/lib/examPackage";
import { focusExamSearch, useExamSearch } from "@/components/tools/ExamSearch";
import { FIND_HEAD_TIMEOUT_MS } from "@/lib/faceCoverage";
import type { MeasuredFace } from "@/lib/measureFace";
import { keepKitWork, kitWork, type KitWork } from "@/lib/kitWork";
import { track, deviceClass } from "@/lib/analytics";
import { nextPaint } from "@/lib/nextPaint";
import {
  clearExamWorkflowDraft,
  consumeWorkflowPayload,
  discardWorkflowPayload,
  getExamWorkflowDraft,
  setWorkflowPayload,
  type WorkflowPayload,
} from "@/lib/workflowHandoff";
import { useSearchParams } from "next/navigation";
import { SAME_EXAM } from "@/components/site/useToolSearch";
import { KitArrived } from "./ExamPackageArrived";
import type { KitFace } from "./ExamPackageNotes";
import { useKitFile } from "./useKitFile";
import { useKitSteps } from "./useKitSteps";
import { useLookBehind } from "./useLookBehind";

type Step = "exam" | "photo" | "signature" | "done";

const usesLivePhotoCapture = (s: PortalSpec) => s.isLiveCapture === true;

/** The first file a form wants: SSC and others take the photo themselves, live. */
const firstStep = (form: KitForm): Step => (form.livePhoto && form.needsSignature ? "signature" : "photo");

/**
 * Fetches what making the files needs as soon as the form is known, so that nobody waits
 * for the face finder, and a line that drops later does no harm. Not for people who only read.
 */
function preloadMaker({ spec, livePhoto, needsSignature }: KitForm) {
  import("@/lib/examPackageMake").catch((err: unknown) => {
    // Choosing a file tries again, and says so when it can't.
    console.warn("[exam-kit] could not preload the file maker", err);
  });
  // The maker fetches these itself while it works: on a slow phone the photo waited for them.
  Promise.all([
    import("pica"),
    needsSignature && import("@/lib/signatureRead"),
    spec.faceCoverage && import("@/lib/measureFace"),
  ]).catch((err: unknown) => console.warn("[exam-kit] could not preload the resizer", err));
  if (livePhoto || !(photoShape(spec) || spec.faceCoverage)) return;
  import("@/lib/headBox")
    .then(({ preloadFaceFinder }) => preloadFaceFinder())
    .catch((err: unknown) => console.warn("[exam-kit] could not preload the face finder", err));
}

const faces = new WeakMap<Blob, Promise<MeasuredFace>>();

/** The face in a finished photo, measured once. "unavailable" when that fails. */
function faceIn(photo: Blob): Promise<MeasuredFace> {
  const measure = async (): Promise<MeasuredFace> => {
    try {
      const [{ measureFace }, { openPicture }] = await Promise.all([
        import("@/lib/measureFace"),
        import("@/lib/examPackageMake"),
      ]);
      const { image, size } = await openPicture(new File([photo], "photo.jpg", { type: "image/jpeg" }));
      return await measureFace(image, size);
    } catch (err) {
      console.warn("[exam-package] could not check the face size", err);
      return { state: "unavailable" };
    }
  };
  const face = faces.get(photo) ?? measure();
  faces.set(photo, face);
  return face;
}

/** The same, but on a slow line the face finder can be on its way for a minute: "checking" by then. */
const faceInTime = (photo: Blob): Promise<KitFace> =>
  Promise.race([
    faceIn(photo),
    new Promise<KitFace>((late) => setTimeout(late, FIND_HEAD_TIMEOUT_MS, { state: "checking" })),
  ]);

const noSubscription = () => () => {};

const uploadOf = (file: File, strayMarks?: boolean): KitUpload => ({ file, turns: 0, crop: null, strayMarks });

/**
 * Files that came from another tool, also from one that didn't keep them for the Kit. An
 * exam the Kit doesn't have is asked for again. Safe to call twice.
 */
function arrivedFiles() {
  const sent = consumeWorkflowPayload(["photo", "signature"]);
  if (sent && getExamWorkflowDraft()?.[sent.kind] !== sent) {
    setWorkflowPayload(sent.blob, sent.filename, { ...sent, rememberForExamKit: true });
  }
  const files = getExamWorkflowDraft();
  return files && { ...files, examId: files.examId && kitForm(files.examId) ? files.examId : undefined };
}

/** Display order of exam categories in the picker. */
const CATEGORY_ORDER: PortalCategory[] = [
  "central",
  "banking",
  "state-psc",
  "national",
  "defence",
  "police",
  "visa",
];

const GROUPED_EXAMS = CATEGORY_ORDER.map((cat) => ({
  cat,
  label: PORTAL_CATEGORY_LABEL[cat],
  items: PORTAL_KEYS.map((k) => PORTAL_PRESETS[k]).filter(
    (s) => portalCategory(s.id) === cat
  ),
})).filter((g) => g.items.length > 0);

const LISTED_EXAMS = GROUPED_EXAMS.flatMap((group) => group.items);

/** In place of a step that isn't ready. */
function StepWait({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[14rem] flex-col items-center justify-center gap-3 text-center text-sm">{children}</div>
  );
}

function Working({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-2 text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> {children}
    </p>
  );
}

/** `?exam=gate`: site search opens the Kit on the exam that was searched for. */
function ExamFromAddress({ onExam }: { onExam: (id: string) => void }) {
  const exam = useSearchParams().get("exam");
  // Always the newest one: it knows which exam and photo are open.
  const latest = React.useRef(onExam);
  latest.current = onExam;
  React.useEffect(() => {
    if (!exam || !Object.hasOwn(PORTAL_PRESETS, exam)) return;
    // Once for each address: the visitor may go back and pick another exam, then
    // search for this one again.
    const open = () => latest.current(exam);
    open();
    window.addEventListener(SAME_EXAM, open);
    return () => window.removeEventListener(SAME_EXAM, open);
  }, [exam]);
  return null;
}

export function ExamPackageTool() {
  // Nothing can have arrived in a document that has just loaded, so this matches the page's HTML.
  const [arrived, setArrived] = React.useState(arrivedFiles);
  const [step, setStep] = React.useState<Step>(() => {
    const sentFor = kitForm(arrived?.examId ?? "");
    return sentFor ? firstStep(sentFor) : "exam";
  });
  const [examId, setExamId] = React.useState<string>(arrived?.examId ?? "");
  // PAN: the same application can be filed with a second agency that sets its own sizes.
  const [onAltRoute, setOnAltRoute] = React.useState(false);
  const photo = useKitFile("photo");
  const signature = useKitFile("signature");
  const { steps, failed: stepsFailed, retry: retrySteps } = useKitSteps(step !== "exam");
  const { query: examQuery, setQuery: setExamQuery, picker } = useExamSearch();
  /** Goes up with every other form or route: files carried in for the one before are dropped. */
  const formRun = React.useRef(0);
  /** The visitor went to another step, or pressed something on this one: files carried in no longer choose it. */
  const moved = React.useRef(false);
  // The photo step went away under "Adjust crop" while the face was measured (31 Dec 2026).
  const stayHere = () => {
    moved.current = true;
  };
  /** Shows the file that came along beside the step for the other one. */
  const [besideStep, setBesideStep] = React.useState(false);
  /** Files that came along are being made. */
  const [bringing, setBringing] = React.useState(0);
  const savedExam = React.useSyncExternalStore(noSubscription, lastExam, () => null);
  const lastTime = savedExam ? kitForm(savedExam) : undefined;
  React.useEffect(() => {
    if (savedExam && !lastTime) forgetLastExam();
  }, [savedExam, lastTime]);

  const form = React.useMemo(() => kitForm(examId, onAltRoute), [examId, onAltRoute]);
  const spec = form?.spec;
  const needsSignature = !!form?.needsSignature;
  const livePhoto = !!form?.livePhoto;

  // The finished photo's face size, for exams that publish a rule (UPSC).
  const photoBlob = photo.asset?.blob;
  const wantsFaceCheck = !!spec?.faceCoverage;
  const [measured, setMeasured] = React.useState<{ blob: Blob; face: KitFace } | null>(null);
  React.useEffect(() => {
    if (!photoBlob || !wantsFaceCheck) return;
    let active = true;
    void faceIn(photoBlob).then((face) => {
      if (active) setMeasured({ blob: photoBlob, face });
    });
    return () => {
      active = false;
    };
  }, [photoBlob, wantsFaceCheck]);
  const face: KitFace = measured && measured.blob === photoBlob ? measured.face : { state: "checking" };
  const behind = useLookBehind(photo.asset?.blob, spec?.photoBackground);

  const { goOn, note: goOnNote } = useGoOn(
    React.useMemo(() => [photo.asset, signature.asset], [photo.asset, signature.asset]),
  );

  // Round-trip through the Name & Date tool: it reads the exam draft, stamps the original
  // upload (the finished JPEG is already cropped and compressed), and its "Continue in the
  // Exam Kit" step brings back a lossless composite that is encoded to the spec once.
  const addNameDate = () => {
    const from = photo.asset?.from;
    const signedFrom = signature.asset?.from;
    if (!from || !examId) return;
    void goOn("/tools/photo-with-name-date/", async () => {
      const { uprightFile } = await import("@/lib/examPackageMake");
      const file = await uprightFile(from);
      // The signature waits there too, or it would have to be chosen again afterwards.
      const signed = signedFrom && (await uprightFile(signedFrom));
      clearExamWorkflowDraft();
      if (signed) {
        const { strayMarks } = signedFrom;
        setWorkflowPayload(signed, signed.name, { kind: "signature", examId, strayMarks, rememberForExamKit: true });
      }
      setWorkflowPayload(file, file.name, { kind: "photo", examId, rememberForExamKit: true });
    });
  };
  const prov = spec ? specProvenance(spec) : undefined;

  React.useEffect(() => {
    track({ name: "tool_view", tool: "exam-package" });
    // What came for the Kit is in `arrived`; discard the generic consume-once
    // copy so it cannot leak into a later unrelated image tool.
    discardWorkflowPayload();
  }, []);

  // The files stay in memory while the tab is open: another file for the same exam joins
  // them, and after Back they are one tap away.
  React.useEffect(() => {
    const bare = (upload: KitUpload | null) => upload && { file: upload.file, turns: upload.turns, crop: upload.crop, strayMarks: upload.strayMarks };
    const now = { photo: bare(photo.upload()) ?? undefined, signature: bare(signature.upload()) ?? undefined };
    if (examId && (now.photo || now.signature)) keepKitWork({ examId, onAltRoute, ...now });
    // `upload` reads what is being made, which changes with these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId, onAltRoute, photo.asset, photo.busy, signature.asset, signature.busy]);

  const reset = () => {
    formRun.current++;
    keepKitWork(null);
    photo.clear();
    signature.clear();
    setExamId("");
    setOnAltRoute(false);
    setArrived(null);
    goTo("exam");
    clearExamWorkflowDraft();
  };

  const goTo = (next: Step) => {
    moved.current = true;
    revealStep.current = true;
    setBesideStep(false);
    setStep(next);
  };

  // The button that was pressed goes away with its step. Without this the next Tab
  // started again from the top of the page.
  const stepName = React.useRef<HTMLDivElement>(null);
  const namedStep = React.useRef(step);
  React.useEffect(() => {
    if (namedStep.current === step) return;
    namedStep.current = step;
    if (document.activeElement === document.body) stepName.current?.focus({ preventScroll: true });
  }, [step]);

  // The exam list is several phone screens long. Choosing one far down it
  // swaps the list for the much shorter photo step, and the page was left at
  // its new bottom, showing the footer (owner on an iPhone, Driving Licence
  // and Voter ID, 12 Dec 2026). Bring the step's top into view instead. The
  // same after Finish, when Download was above the screen, and for the next exam.
  const stepsTop = React.useRef<HTMLElement>(null);
  const revealStep = React.useRef(false);
  // Not under a finger: the page above has an ad in it.
  const touched = React.useRef(false);
  React.useEffect(() => {
    const note = () => {
      touched.current = true;
    };
    const events = ["pointerdown", "wheel", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, note, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, note));
  }, []);
  // Files from another tool: the steps are below the page's heading and search
  // box, and nothing on the first screen said they arrived. Shown at once, and
  // again when they are made, in case the page has grown above.
  const [madeArrived, setMadeArrived] = React.useState(false);
  const cameWithFiles = React.useRef(!!arrived);
  React.useEffect(() => {
    if (cameWithFiles.current && !touched.current) stepsTop.current?.scrollIntoView({ block: "start" });
  }, [madeArrived]);
  React.useEffect(() => {
    if (!revealStep.current) return;
    revealStep.current = false;
    const top = stepsTop.current;
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: "start" });
  }, [step, examId]);

  const chooseExam = (id: string) => {
    const chosen = kitForm(id);
    if (!chosen) return;
    track({ name: "exam_select", exam: id });
    // Files made, or still being made, for another exam were sized to its limits.
    if (id !== examId) {
      formRun.current++;
      photo.clear();
      signature.clear();
      setOnAltRoute(false);
      // So were files sent here for another exam. Others are made again for this one.
      if (arrived?.examId) setArrived(null);
    }
    setExamId(id);
    goTo(firstStep(chosen));
    preloadMaker(chosen);
    track({ name: "tool_start", tool: "exam-package", device: deviceClass() });
  };

  /** From the address, or from the search box above the steps. */
  const openExam = (id: string) => {
    chooseExam(id);
    stepsTop.current?.scrollIntoView({ block: "start" });
  };
  React.useEffect(() => {
    picker.current = {
      exams: LISTED_EXAMS,
      open: (id) => {
        openExam(id);
        // The button stays above, by the search box: the next Tab went on from there.
        stepName.current?.focus({ preventScroll: true });
      },
      showList: () => step !== "exam" && goTo("exam"),
    };
  });

  /** The same pictures again, to the other agency's sizes. */
  const switchRoute = () => {
    const other = kitForm(examId, !onAltRoute);
    if (!other) return;
    const uploads = { photo: photo.upload(), signature: signature.upload() };
    formRun.current++;
    photo.clear();
    signature.clear();
    setOnAltRoute(!onAltRoute);
    // The shape is another one, so the crop is made afresh.
    if (uploads.photo) void photo.make(other, { ...uploads.photo, crop: null });
    if (uploads.signature) void signature.make(other, uploads.signature);
  };

  /** Makes files the visitor has chosen before, and goes on to the first step that wants something. */
  const bring = async (to: KitForm, files: Partial<Record<KitKind, KitUpload>>, look?: KitKind) => {
    moved.current = false;
    setBesideStep(true);
    preloadMaker(to);
    const run = formRun.current;
    setBringing((n) => n + 1);
    const [photoMade, signatureMade] = await Promise.all([
      files.photo ? photo.make(to, files.photo) : null,
      files.signature && to.needsSignature ? signature.make(to, files.signature) : null,
    ]);
    // Too small a face is put right on the photo step: later on, only Back leads there.
    const faceMade = photoMade && to.spec.faceCoverage ? await faceInTime(photoMade.blob) : null;
    // A tap made while the page was busy with that comes first.
    if (faceMade) await nextPaint();
    setBringing((n) => n - 1);
    if (formRun.current !== run) return;
    if (!moved.current) {
      // A photo with something to look at is shown large, with the ways to put it right.
      const photoDone = photoMade ? !photoNeedsLook(to, photoMade, faceMade) && look !== "photo" : to.livePhoto;
      if (!photoDone && !to.livePhoto) setStep("photo");
      else if (to.needsSignature && (!signatureMade || look === "signature")) setStep("signature");
      else setStep("done");
    }
    setMadeArrived(true);
  };

  // The files that arrived, for the exam they came with or the one chosen here.
  React.useEffect(() => {
    if (!form || !arrived) return;
    // They live in this component now: a later, separate visit starts empty.
    clearExamWorkflowDraft();
    const toUpload = (payload: WorkflowPayload) =>
      uploadOf(
        new File([payload.blob], payload.filename, {
          type: payload.blob.type || "application/octet-stream",
        }),
        payload.strayMarks,
      );
    const { photo: newPhoto, signature: newSignature } = arrived;
    const had = kitWork();
    const same = (newPhoto || newSignature) && had?.examId === form.id && !had.saved ? had : undefined;
    const other = !newPhoto ? "photo" : !newSignature ? "signature" : undefined;
    // A second photo for this exam, with the signature made beside the first one, may be
    // another person's: the visitor sees that signature on its own step before Download.
    // The same the other way round, and for a file that didn't come from this exam's page.
    const look = other && same?.[other] && (!arrived.examId || (same.photo && same.signature)) ? other : undefined;
    void bring(
      form,
      {
        photo: newPhoto ? toUpload(newPhoto) : same?.photo,
        signature: newSignature ? toUpload(newSignature) : same?.signature,
      },
      look,
    );
    // Made to the form of this render, once for each exam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId]);

  /** What the visitor had here before leaving, while nothing else is open. */
  const last = kitWork();
  const lastForm =
    last && !photo.upload() && !signature.upload() && !arrived?.photo && !arrived?.signature && (step === "exam" || last.examId === examId)
      ? kitForm(last.examId, last.onAltRoute)
      : undefined;
  const bringBack = (work: KitWork, to: KitForm) => {
    formRun.current++;
    setArrived(null);
    setExamId(work.examId);
    setOnAltRoute(work.onAltRoute);
    goTo(firstStep(to));
    stepsTop.current?.scrollIntoView({ block: "start" });
    void bring(to, work);
  };
  // Back leaves the page as far down as it was. A frame later, because the browser restores
  // that place after React has drawn.
  const lastRow = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      lastRow.current?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  /** The visitor's own choice replaces a file that arrived. */
  const choose = (kind: KitKind, file: File) => {
    if (!form) return;
    setArrived((files) => files && { ...files, [kind]: undefined });
    void (kind === "photo" ? photo : signature).make(form, uploadOf(file));
  };

  const finish = () => {
    goTo("done");
    track({ name: "tool_success", tool: "exam-package", device: deviceClass() });
  };

  const STEPS: { id: Step; label: string }[] = [
    { id: "exam", label: "Exam" },
    // Where the form takes the photo itself, a spare one comes last, and only if it is wanted.
    ...(livePhoto && needsSignature
      ? [
          { id: "signature" as Step, label: "Signature" },
          ...(step === "photo" || photo.asset ? [{ id: "photo" as Step, label: "Photo" }] : []),
        ]
      : [
          { id: "photo" as Step, label: "Photo" },
          ...(needsSignature ? [{ id: "signature" as Step, label: "Signature" }] : []),
        ]),
    { id: "done", label: "Done" },
  ];
  const stepIndex = STEPS.findIndex((s) => s.id === step);
  // A spare photo turned or replaced a moment before Finish: Download would give the old one.
  const making = photo.busy ?? signature.busy;
  const missing = !livePhoto && !photo.asset ? "photo" : livePhoto && !signature.asset ? "signature" : null;
  const signatureNext = needsSignature && !(livePhoto && signature.asset);

  const altRoute = form?.route;
  const routeChoice = altRoute && (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <p role="status" className="text-ink">
        {onAltRoute
          ? `Set to ${altRoute.label}: photo ${altRoute.photo.widthPx} × ${altRoute.photo.heightPx} px, under ${altRoute.photo.limitKb} KB; signature under ${altRoute.signature.limitKb} KB.`
          : `Set to ${altRoute.primaryLabel}. Applying through ${altRoute.label}?`}
      </p>
      <Button type="button" variant="outline" className="border-brand text-brand" onClick={switchRoute}>
        Use {onAltRoute ? altRoute.primaryLabel : altRoute.label} sizes
      </Button>
      {onAltRoute && (
        <a
          href={altRoute.source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-muted-foreground underline"
        >
          {altRoute.source.label}, checked {formatIsoDate(altRoute.checkedOn)}
        </a>
      )}
    </div>
  );

  return (
    <ToolCard className="min-w-0">
      <React.Suspense fallback={null}>
        <ExamFromAddress onExam={openExam} />
      </React.Suspense>
      <CardContent className="min-w-0 space-y-6 p-4 sm:p-6">
        {/* Stepper — premium progress bar with connecting fill */}
        <nav ref={stepsTop} aria-label="Progress" className="scroll-mt-20">
          <ol role="list" className="flex min-w-0 items-center">
            {STEPS.map((s, i) => (
              <React.Fragment key={s.id}>
                <li
                  aria-current={i === stepIndex ? "step" : undefined}
                  className="flex shrink-0 items-center gap-2"
                >
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                      i < stepIndex
                        ? "bg-brand text-white"
                        : i === stepIndex
                          ? "bg-brand/10 text-brand ring-2 ring-brand"
                          : "bg-muted text-ink-faint"
                    }`}
                  >
                    {i < stepIndex ? <Check className="h-4 w-4" strokeWidth={2.5} /> : i + 1}
                  </span>
                  <span
                    className={`hidden text-sm font-semibold sm:inline ${
                      i <= stepIndex ? "text-ink" : "text-muted-foreground"
                    }`}
                  >
                    {s.label}
                  </span>
                </li>
                {i < STEPS.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`mx-2 h-0.5 flex-1 rounded-full transition-colors ${
                      i < stepIndex ? "bg-brand" : "bg-hairline"
                    }`}
                  />
                )}
              </React.Fragment>
            ))}
          </ol>
        </nav>
        <div ref={stepName} tabIndex={-1} aria-live="polite" aria-atomic="true" className="sr-only">
          {STEPS[stepIndex]?.label} step
        </div>

        {last && lastForm && (
          <div ref={lastRow} className="scroll-mb-40 scroll-mt-20">
            <KitArrived files={[last.photo, last.signature].flatMap((kept) => kept?.file ?? [])}>
              <p className="font-semibold">{lastForm.shortName}</p>
              <button
                type="button"
                onClick={() => bringBack(last, lastForm)}
                className="py-1 text-left font-semibold text-brand underline underline-offset-2"
              >
                Use your last {[last.photo && "photo", last.signature && "signature"].filter(Boolean).join(" and ")} again
              </button>
            </KitArrived>
          </div>
        )}

        {/* Step 1: pick exam — grouped premium cards with the spec preview */}
        {step === "exam" && (() => {
          const { exams: matching, closest } = findExams(LISTED_EXAMS, examQuery);
          const filteredGroups = GROUPED_EXAMS.map((group) => ({
            ...group,
            items: group.items.filter((s) => matching.includes(s)),
          })).filter((g) => g.items.length > 0);
          const here = [arrived?.photo, arrived?.signature].filter((file) => !!file);

          return (
          <div className="min-w-0 space-y-6">
            {here.length > 0 && (
              <KitArrived files={here.map((file) => file.blob)}>
                <p role="status">
                  Your {here.map((file) => file.kind).join(" and ")} {here.length > 1 ? "are" : "is"} here. Choose your
                  exam below.
                </p>
                <button
                  type="button"
                  onClick={focusExamSearch}
                  className="py-1 font-semibold text-brand underline underline-offset-2"
                >
                  Search exams
                </button>
              </KitArrived>
            )}

            <div className="flex items-start gap-3">
              <ToolIconTile name="FileStack" category="exam" />
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-ink">
                  Which exam or form are you applying for?
                </h3>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Pick your exam — we&apos;ll size your photo &amp; signature to the
                  selected published requirements, then bundle them for upload.
                </p>
              </div>
            </div>

            {/* Its place is kept from the first paint: LAST_EXAM_SCRIPT in lib/lastExam.ts. */}
            {!examQuery.trim() && (
              <div className={lastTime ? "min-h-11" : "hidden min-h-11 [[data-last-exam]_&]:block"}>
                {lastTime && (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 w-full border-brand text-brand sm:w-auto"
                    onClick={() => chooseExam(lastTime.id)}
                  >
                    Continue with {lastTime.shortName} <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </Button>
                )}
              </div>
            )}

            {examQuery.trim() && filteredGroups.length > 0 && (
              <p className="text-[14px] text-muted-foreground">
                {closest
                  ? `No exact match for “${examQuery.trim()}”. These are the closest.`
                  : `Showing exams matching “${examQuery.trim()}”.`}{" "}
                <button
                  type="button"
                  onClick={() => setExamQuery("")}
                  className="font-semibold text-brand hover:underline"
                >
                  Clear search
                </button>
              </p>
            )}

            {filteredGroups.length === 0 && (
              <div className="rounded-xl border border-dashed border-hairline-strong p-8 text-center">
                <p className="text-sm text-muted-foreground">
                  No exam matches “{examQuery.trim()}”.
                </p>
                <button
                  type="button"
                  onClick={() => setExamQuery("")}
                  className="mt-2 text-[14px] font-semibold text-brand hover:underline"
                >
                  Clear search
                </button>
              </div>
            )}

            {filteredGroups.map((group, groupIndex) => (
              <React.Fragment key={group.cat}>
                {/* The page's Tool-Content unit, between the first and second
                    groups of exams (4 Dec 2026): below the picker it sat 10
                    phone screens down and was 7% viewable. Only while the list
                    is long enough to scroll past it; a full row of its own,
                    clear of the cards. */}
                {groupIndex === 1 && <AdSlot placement="tool-content" className="pt-1" />}
                <div className="min-w-0 space-y-2.5">
                  <h4 className="eyebrow text-ink-soft">{group.label}</h4>
                  <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {group.items.map((s) => {
                      const sig = sigKbText(s);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => chooseExam(s.id)}
                          className="ep-card group flex min-w-0 flex-col gap-2 p-3.5 text-left"
                        >
                          <span className="flex min-w-0 items-center justify-between gap-2">
                            <span className="min-w-0 break-words font-semibold text-ink">
                              {/* "neet ug" finds NTA, so the answer has to say that NTA is NEET's. */}
                              {examQuery.trim() ? s.name : s.name.split(" (")[0]}
                            </span>
                            <ArrowRight className="h-4 w-4 shrink-0 -translate-x-1 text-ink-faint opacity-0 transition-all group-hover:translate-x-0 group-hover:text-brand group-hover:opacity-100" />
                          </span>
                          <span className="flex min-w-0 flex-wrap gap-1.5">
                            <span className="rounded-md bg-[hsl(174_72%_30%/0.10)] px-2 py-0.5 font-mono text-xs font-medium text-[hsl(174_72%_28%)]">
                              {usesLivePhotoCapture(s) ? "Photo: live capture" : `Photo ${photoKbText(s)}`}
                            </span>
                            {sig && (
                              <span className="rounded-md bg-[hsl(8_75%_45%/0.10)] px-2 py-0.5 font-mono text-xs font-medium text-[hsl(8_75%_45%)]">
                                Sign {sig}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </React.Fragment>
            ))}
          </div>
          );
        })()}

        {/* Spec banner (steps 2+) — premium amber-accented card */}
        {form && spec && step !== "exam" && (
          <div className="flex items-start gap-3 rounded-xl border border-[hsl(33_85%_45%/0.25)] bg-[hsl(33_92%_46%/0.06)] p-3.5">
            <ToolIconTile name="FileStack" category="exam" size="sm" />
            <div className="min-w-0 text-sm">
              <p className="font-semibold text-ink">{form.route ? form.title : form.shortName}</p>
              <p className="mt-0.5 font-mono text-[12px] leading-relaxed text-ink-soft">
                {livePhoto ? "Photo: live capture" : `Photo ${photoKbText(spec)}`}
                {!livePhoto && photoDimsPx(spec) ? ` · ${photoDimsPx(spec)}` : ""}
                {needsSignature && sigKbText(spec) ? ` · Signature ${sigKbText(spec)}` : ""}
              </p>
              {prov && !prov.verified && prov.url ? (
                <a
                  href={prov.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-block text-[12px] font-medium text-brand underline"
                >
                  Confirm on the official source
                </a>
              ) : null}
            </div>
          </div>
        )}

        {!steps && step !== "exam" && (
          <StepWait>
            {stepsFailed ? (
              <>
                <p role="alert" className="text-destructive">
                  This step couldn&apos;t open. Check your connection and try again.
                </p>
                <Button type="button" variant="outline" size="sm" onClick={retrySteps}>
                  Try again
                </Button>
              </>
            ) : (
              <Working>Opening the next step…</Working>
            )}
          </StepWait>
        )}

        {/* Step 2: photo */}
        {steps && step === "photo" && form && spec && (
          <div className="space-y-4" onClickCapture={stayHere}>
            {livePhoto && (
              <p className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
                This exam&apos;s form takes your photo live through the camera, so you don&apos;t need a photo file. You can prepare a spare one, but upload it only if your form shows a photo-upload field.
              </p>
            )}
            {routeChoice}
            {form.needsNameDate && !(photo.asset && hasNameDate(photo.asset)) && (
              <div className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
                <p>
                  {form.shortName} requires your <strong>name and the date the photo was taken</strong> printed
                  below the photo. If your photo doesn&apos;t already show them, add them before you finish.
                </p>
                {photo.asset && (
                  <Button type="button" size="sm" variant="outline" className="mt-2" onClick={addNameDate} disabled={!!photo.busy}>
                    Add name &amp; date to this photo
                  </Button>
                )}
                {goOnNote && <div className="mt-2">{goOnNote}</div>}
              </div>
            )}
            {besideStep && !photo.asset && !livePhoto && <steps.KitOtherFile kind="signature" form={form} file={signature} />}
            <steps.KitUploadStep
              kind="photo"
              label={livePhoto ? "Add a spare photo (optional)" : "Upload your passport-style photo"}
              hint={
                livePhoto
                  ? `We make it a JPG under ${spec.photoLimitKb} KB.`
                  : `We resize and compress it to the ${spec.photoLimitKb} KB limit automatically.`
              }
              file={photo}
              cropShape={photoShape(spec)}
              notes={
                photo.asset && (
                  <steps.PhotoNotes photo={photo.asset} rule={spec.faceCoverage} face={face} onCrop={photo.recrop} />
                )
              }
              mayPass={bringing > 0}
              noting={wantsFaceCheck && face.state === "checking"}
              onFile={(file) => choose("photo", file)}
              onNext={signatureNext ? () => goTo("signature") : finish}
              onBack={() => goTo(livePhoto && needsSignature ? "signature" : "exam")}
              nextLabel={signatureNext ? "Next: signature" : "Finish"}
              targetKb={spec.photoLimitKb}
              minKb={spec.photoMinKb}
            />
          </div>
        )}

        {/* Step 3: signature */}
        {steps && step === "signature" && form && spec && (
          <div className="space-y-4" onClickCapture={stayHere}>
            {livePhoto && (
              <p className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
                This exam&apos;s form takes your photo live through the camera, so you don&apos;t need a photo file.
              </p>
            )}
            {spec.sigCopies && spec.sigCopies > 1 && signature.asset?.stacked !== spec.sigCopies && !(signature.asset && maybeSideways(signature.asset)) && (
              <p className="border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
                {form.shortName} needs your signature {spec.sigCopies} times, one below another, on one image.
                Sign {spec.sigCopies} times in black ink on plain white paper, leave clear space between them, then
                photograph or scan the whole sheet.
              </p>
            )}
            {besideStep && !signature.asset && <steps.KitOtherFile kind="photo" form={form} file={photo} />}
            <steps.KitUploadStep
              kind="signature"
              label="Upload a scan/photo of your signature"
              hint={`We resize and compress it to the ${spec.sigLimitKb} KB limit automatically.`}
              file={signature}
              notes={
                signature.asset && (
                  <steps.SignatureNotes signature={signature.asset} form={form} onTurn={signature.turn} />
                )
              }
              mayPass={bringing > 0}
              onFile={(file) => choose("signature", file)}
              onNext={finish}
              onBack={() => goTo(livePhoto ? "exam" : "photo")}
              nextLabel="Finish"
              targetKb={spec.sigLimitKb!}
              minKb={spec.sigMinKb}
            />
            {livePhoto && (
              <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={() => goTo("photo")}>
                Add a spare photo (optional)
              </Button>
            )}
          </div>
        )}

        {/* Step 4: done */}
        {steps &&
          step === "done" &&
          form &&
          (making ? (
            <StepWait>
              <Working>{making}</Working>
            </StepWait>
          ) : missing ? (
            <div className="space-y-3">
              <p className="text-sm text-destructive">
                {missing === "photo"
                  ? "No photo found. Please upload your photo first."
                  : "No signature found. Please upload your signature first."}
              </p>
              <Button variant="outline" size="sm" onClick={() => goTo(missing)}>
                <ChevronLeft className="h-4 w-4" /> Back to {missing}
              </Button>
            </div>
          ) : (
            <steps.KitDone
              form={form}
              photo={photo.asset}
              signature={signature.asset}
              face={face}
              behind={behind}
              onSaved={() => {
                const work = kitWork();
                if (work) keepKitWork({ ...work, saved: true });
              }}
              onBack={() => goTo(STEPS[STEPS.length - 2].id)}
              onReset={reset}
            />
          ))}
      </CardContent>
    </ToolCard>
  );
}
