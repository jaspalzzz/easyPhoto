"use client";

import * as React from "react";
import { Uploader } from "@/components/tool/Uploader";
import { useShowOnce } from "@/components/tool/useShowOnce";
import { Button } from "@/components/ui/button";
import { Flag } from "@/components/site/Flag";
import { useGoOn } from "@/components/site/useGoOn";
import { useToolStore } from "@/store/useToolStore";
import { hubCountries } from "@/lib/makerPages";
import { loadLastPhoto, photoLeftHere, setWorkflowPayload, WORKFLOW_GENERIC_IMAGE_KINDS } from "@/lib/workflowHandoff";
import { cn } from "@/lib/utils";
import { CONNECTION_LOST } from "@/lib/loadError";
import { track } from "@/lib/analytics";

/**
 * On the passport hub, "India" means a passport size photo for a form, made on
 * this page. Indian passport applicants rarely need a photo of their own, so
 * the India passport maker (a close-up for missions abroad and small children)
 * is a link under it.
 */
const FORM_PHOTO_COUNTRY = "india";

type FormPhotoComponent = typeof import("@/components/tools/FormPhotoTool").FormPhotoTool;

interface Opt {
  key: string;
  flag: string;
  label: string;
  path: string;
}

const LastPhoto = React.lazy(loadLastPhoto);

/**
 * In-hero quick start: pick a country, drop a photo — we stash the file and
 * route to that maker page, which processes it immediately. India on the
 * passport hub opens here instead (FORM_PHOTO_COUNTRY).
 *
 * `kind` selects which maker pages to offer:
 *  - "primary" (homepage): every launch country → its main page
 *  - "passport" / "visa" (hub pages): the maker pages of that kind
 */
export function HeroStarter({
  kind = "primary",
}: {
  kind?: "primary" | "passport" | "visa";
}) {
  const { goOn, stay, note } = useGoOn();
  const setPendingFile = useToolStore((s) => s.setPendingFile);
  // A photo handed over by another tool (e.g. camera-capture's "Make a
  // passport photo") arrives before the country is known. Keep it and let the
  // user pick the country, instead of showing an empty drop zone that loses it.
  // Only ever set after a client-side navigation, so SSR output is unaffected.
  const pendingFile = useToolStore((s) => s.pendingFile);

  // Single source of truth (lib/makerPages hubCountries) so this picker and the
  // "size by country" grid can never drift apart. "primary" (homepage) behaves
  // like the passport hub: every launch country.
  const opts: Opt[] = hubCountries(kind === "visa" ? "visa" : "passport").map(
    (c) => ({ key: c.key, flag: c.flag, label: c.label, path: c.path })
  );

  const [sel, setSel] = React.useState(opts[0]?.path ?? "");

  // On the HOMEPAGE only, curate the full launch list (22+) to a tight set so
  // the starter card stays compact — the rest are one tap behind a quiet
  // "+N more". The dedicated Passport/Visa hubs are about choosing a country,
  // so they always show every option.
  const TOP = 8;
  const collapsible = kind === "primary";
  const [showAll, setShowAll] = React.useState(false);
  const visible = !collapsible || showAll ? opts : opts.slice(0, TOP);
  const hiddenCount = opts.length - TOP;

  const formPath = kind === "passport" ? opts.find((o) => o.key === FORM_PHOTO_COUNTRY)?.path : undefined;
  const wantsForm = sel === formPath;
  const [FormPhoto, setFormPhoto] = React.useState<FormPhotoComponent | null>(null);
  // The photo being made here, kept so another country can be picked for it.
  const [formFile, setFormFile] = React.useState<File | null>(null);
  const [opening, setOpening] = React.useState(false);
  const [openFailed, setOpenFailed] = React.useState(false);
  // The country can change while the tool is still loading.
  const selRef = React.useRef(sel);
  const body = React.useRef<HTMLDivElement>(null);
  // Space for the tool, held from the tap on the drop zone: a phone's photo
  // picker stays open so long that growing the page afterwards counts as a
  // jump (0.33 at 390 px, 10 Dec 2026). More than a screen, because the page may
  // scroll to the photo just before the tool fills the space (0.21, 28 Dec 2026).
  const [reserved, setReserved] = React.useState(false);
  const left = photoLeftHere(WORKFLOW_GENERIC_IMAGE_KINDS);
  React.useEffect(() => {
    const el = body.current;
    // The file picker was closed without a photo.
    const release = () => setReserved(false);
    el?.addEventListener("cancel", release, true);
    return () => el?.removeEventListener("cancel", release, true);
  }, []);
  // A photo that came along from another tool waits below a phone's first screen, and
  // looked lost there (30 Dec 2026).
  const arrived = React.useRef<HTMLDivElement>(null);
  const [openedAt] = React.useState(() => performance.now());
  const showArrived = useShowOnce(arrived, openedAt);
  React.useEffect(() => showArrived(), [showArrived]);
  const showForm = wantsForm && !!FormPhoto && !!formFile;
  // The drop zone that had the focus is gone.
  React.useEffect(() => {
    if (showForm) body.current?.focus({ preventScroll: true });
  }, [showForm]);

  // One load at a time; a failed one can be tried again.
  const loading = React.useRef<Promise<typeof import("@/components/tools/FormPhotoTool")> | null>(null);
  const loadFormPhoto = () =>
    (loading.current ??= import("@/components/tools/FormPhotoTool").catch((err: unknown) => {
      loading.current = null;
      throw err;
    }));

  const prepare = (e: React.MouseEvent) => {
    if (!wantsForm) return;
    // With the tool open, only its own drop zone (after "New image") leads to a photo.
    if (showForm && !(e.target as Element).closest('[role="button"]')) return;
    setReserved(true);
    loadFormPhoto().catch((err: unknown) => {
      console.warn("[passport-photo] could not preload the photo tool", err);
    });
  };

  /** The photo waits in the store, so it is still here when the maker can't be reached. */
  const openMaker = (path: string, file: File) => {
    setPendingFile(file);
    void goOn(path, () => {});
  };

  const start = async (file: File) => {
    if (!wantsForm) {
      openMaker(sel, file);
      return;
    }
    setOpening(true);
    setReserved(true);
    setOpenFailed(false);
    try {
      const { FormPhotoTool } = await loadFormPhoto();
      if (selRef.current !== formPath) {
        setPendingFile(file);
        return;
      }
      setWorkflowPayload(file, file.name, { kind: "photo" });
      setPendingFile(null);
      setFormPhoto(() => FormPhotoTool);
      setFormFile(file);
    } catch (err) {
      // Weak signal, or a new release since the page opened: keep the photo.
      console.error("[passport-photo] could not open the photo tool", err);
      setPendingFile(file);
      setOpenFailed(true);
    } finally {
      setOpening(false);
    }
  };

  const pick = (o: Opt) => {
    stay();
    setSel(o.path);
    selRef.current = o.path;
    setReserved(false);
    setOpenFailed(false);
    if (formFile && o.path !== formPath) {
      setPendingFile(formFile);
      setFormFile(null);
    }
    track({ name: "country_select", country: o.key });
  };

  if (opts.length === 0) return null;

  return (
    <div className="panel overflow-hidden">
      {/* Less space on a phone: the ad at its bottom covered part of the upload button
          (390 x 844, 30 Dec 2026). */}
      <div className="border-b border-hairline px-5 py-4 max-sm:py-3 sm:px-6">
        <span className="eyebrow flex items-center gap-2">
          <span className="text-ink-faint">01</span> Choose country
        </span>
        <div className="mt-3 flex flex-wrap gap-1.5 max-sm:mt-2">
          {visible.map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => pick(o)}
              aria-pressed={sel === o.path}
              className={cn(
                "inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors",
                sel === o.path
                  ? "border-brand bg-brand text-brand-foreground"
                  : "border-hairline-strong bg-paper text-foreground hover:border-brand/40 hover:bg-brand-soft/40"
              )}
            >
              <Flag country={o.flag} />
              {o.label}
            </button>
          ))}
          {collapsible && !showAll && hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="inline-flex items-center gap-1 rounded-md border border-dashed border-hairline-strong px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:border-brand/40 hover:text-brand"
            >
              +{hiddenCount} more
            </button>
          )}
        </div>
      </div>

      <div className="px-5 py-4 max-sm:pt-3 sm:px-6">
        <span className="eyebrow flex items-center gap-2">
          <span className="text-ink-faint">02</span> Add your photo
        </span>
        <div
          ref={body}
          tabIndex={-1}
          onClickCapture={prepare}
          className={cn("mt-3 focus:outline-none max-sm:mt-2", reserved && "min-h-[150vh] has-[[data-upload-error]]:min-h-0")}
        >
          {openFailed && (
            <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-300">
              {CONNECTION_LOST}
            </p>
          )}
          {note && <div className="mb-3">{note}</div>}
          {opening ? (
            <p role="status" className="flex min-h-[230px] items-center justify-center text-sm text-muted-foreground">
              Opening your photo…
            </p>
          ) : showForm && FormPhoto ? (
            <div className="space-y-3">
              <FormPhoto
                onPhoto={(file) => {
                  setFormFile(file);
                  // The photo is on the page now, and holds its own space.
                  setReserved(false);
                }}
              />
              {/* Not while the photo opens: the tool would push it off the screen. */}
              {formPath && !reserved && (
                <p className="text-sm text-muted-foreground">
                  Applying for an Indian passport abroad, or for a child under four?{" "}
                  <button
                    type="button"
                    className="font-medium text-brand hover:underline"
                    onClick={() => {
                      if (formFile) openMaker(formPath, formFile);
                    }}
                  >
                    Use the India passport photo maker
                  </button>
                  .
                </p>
              )}
            </div>
          ) : pendingFile ? (
            <div ref={arrived} className="scroll-mb-40 rounded-lg border border-brand/40 bg-brand-soft/20 p-4 text-sm">
              <p className="font-medium text-ink">Your photo is ready.</p>
              <p className="mt-1 text-muted-foreground">
                Choose your country above, then continue — no need to add it again.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" onClick={() => void start(pendingFile)}>
                  Continue with this photo
                </Button>
                <Button type="button" variant="outline" onClick={() => { stay(); setPendingFile(null); }}>
                  Use a different photo
                </Button>
              </div>
            </div>
          ) : (
            <>
              {left && (
                <React.Suspense fallback={null}>
                  <LastPhoto file={left} photo onFile={(file) => void start(file)} />
                </React.Suspense>
              )}
              <Uploader onFile={(file) => void start(file)} allowCamera onCameraCancel={() => setReserved(false)} className="py-10" />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
