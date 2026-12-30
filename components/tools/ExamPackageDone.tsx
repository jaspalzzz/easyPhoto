"use client";

import * as React from "react";
import { Check, Download, Loader2, RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ComplianceReceipt } from "@/components/site/ComplianceReceipt";
import { SupportInline } from "@/components/site/SupportInline";
import { ToolLimitationsNotice } from "@/components/site/ToolLimitationsNotice";
import { backgroundReceiptCheck, type BackgroundLook } from "@/lib/compliance";
import { downloadBlob } from "@/lib/download";
import {
  kitChecks,
  kitFileName,
  kitReadme,
  NAME_DATE_CHECK,
  photoKbText,
  sigKbText,
  type KitAsset,
  type KitForm,
  type KitKind,
} from "@/lib/examPackage";
import type { FaceFinding } from "@/lib/faceCoverage";
import { rememberLastExam } from "@/lib/lastExam";
import { isConnectionError } from "@/lib/loadError";
import { ZIP_NOT_LOADED, ZIP_NOT_MADE } from "@/lib/manyFilesWords";
import { DocumentsPdfStep } from "./DocumentsPdfStep";
import { KitAssetCard, KitBack, KitNotice } from "./ExamPackageStep";

/** One file, under the name its form uses. */
export function saveKitFile(form: KitForm, asset: KitAsset) {
  rememberLastExam(form.id);
  downloadBlob(asset.blob, kitFileName(form, asset), "exam-package");
}

/** The last step: what the files measure, and Download. */
export function KitDone({
  form,
  photo,
  signature,
  face,
  behind,
  onSaved,
  onBack,
  onReset,
}: {
  form: KitForm;
  photo: KitAsset | null;
  signature: KitAsset | null;
  /** The face in the finished photo, for exams that publish a rule. */
  face: FaceFinding;
  /** What stands behind the person in it, for forms that name a background. */
  behind: BackgroundLook | "checking" | null;
  /** Every file here has been downloaded. */
  onSaved: () => void;
  onBack: () => void;
  onReset: () => void;
}) {
  const { spec, livePhoto, needsNameDate, shortName, route } = form;
  const background = spec.photoBackground ? backgroundReceiptCheck(behind, spec.photoBackground) : null;
  const checks = kitChecks(form, { photo, signature, face, background });
  const allMeasuredOk = checks.every((check) => check.ok || check === NAME_DATE_CHECK);
  // With nothing to look at, Download comes first: it was off a small phone's screen. Decided
  // once, so that a check that ends later doesn't move the button under the finger.
  const [downloadFirst] = React.useState(() => allMeasuredOk && !photo?.qualityReduced);
  const assets = [photo, signature].filter((asset) => asset !== null);
  const [zipping, setZipping] = React.useState(false);
  const [zipError, setZipError] = React.useState<string | null>(null);

  const savedKinds = React.useRef(new Set<KitKind>());
  const noteSaved = (files: KitAsset[]) => {
    files.forEach(({ kind }) => savedKinds.current.add(kind));
    if (assets.every(({ kind }) => savedKinds.current.has(kind))) onSaved();
  };
  const saveOne = (asset: KitAsset) => {
    saveKitFile(form, asset);
    noteSaved([asset]);
  };

  /** Every file under the name its form uses, with a README of the rules they were sized to. */
  const saveAll = async () => {
    if (assets.length === 1) return saveOne(assets[0]);
    setZipping(true);
    setZipError(null);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      for (const asset of assets) zip.file(kitFileName(form, asset), asset.blob);
      zip.file(`${form.id}-README.txt`, kitReadme(form, photo, signature));
      const kit = await zip.generateAsync({ type: "blob" });
      rememberLastExam(form.id);
      downloadBlob(kit, `${form.id}-application-kit.zip`, "exam-package");
      noteSaved(assets);
    } catch (e) {
      console.error(e);
      setZipError(isConnectionError(e) ? ZIP_NOT_LOADED : ZIP_NOT_MADE);
    } finally {
      setZipping(false);
    }
  };

  const downloads = (
    <div className="space-y-3">
      {/* It wraps, or the longer text ran past the button's edge on a narrow phone. */}
      <Button
        variant="cta"
        className="h-auto w-full whitespace-normal py-3 text-center leading-snug"
        onClick={saveAll}
        disabled={zipping}
      >
        {zipping ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" strokeWidth={1.75} />
        ) : (
          <Download className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        )}
        {assets.length === 1 ? `Download ${assets[0].kind}` : "Download all as ZIP (photo + signature)"}
      </Button>
      {zipError && (
        <p role="alert" className="border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive">
          {zipError}
        </p>
      )}
      {/* Forms take the files one by one, and not every phone opens a ZIP. */}
      {assets.length > 1 && (
        // Side by side, or one under the other when the words are large.
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-2">
          {assets.map((asset) => (
            <Button
              key={asset.kind}
              variant="outline"
              className="h-auto min-h-10 whitespace-normal border-brand px-2 text-brand"
              aria-label={`Download ${asset.kind} only`}
              onClick={() => saveOne(asset)}
            >
              <Download className="h-4 w-4 shrink-0" strokeWidth={1.75} />{" "}
              {asset.kind === "photo" ? "Photo only" : "Signature only"}
            </Button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <KitBack onClick={onBack} />
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Check className="h-4 w-4 text-brand" /> Your {form.title} prepared files
      </h3>

      {downloadFirst && downloads}

      {/* The verdict the applicant came for. */}
      <ComplianceReceipt
        requirement={shortName}
        checks={checks}
        uncheckedHeading={
          needsNameDate && allMeasuredOk
            ? "Size is right. Check that your photo shows your name and the date."
            : undefined
        }
      />

      {photo?.qualityReduced && (
        <KitNotice>
          Photo quality was reduced to fit {spec.photoLimitKb} KB at the required size. Zoom in and check your face is still
          sharp — if it looks blurry, crop closer or retake the photo in brighter light.
        </KitNotice>
      )}

      {!downloadFirst && downloads}

      <div className="grid gap-4 sm:grid-cols-2">
        {assets.map((asset) => (
          <KitAssetCard key={asset.kind} asset={asset} />
        ))}
      </div>

      <SupportInline />

      {/* What now — the moment after download is where applicants
          feel most alone; walk them to the portal. */}
      <div className="rounded-lg border border-hairline bg-paper p-4 text-sm">
        <p className="font-semibold text-ink">Next steps</p>
        <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-muted-foreground">
          <li>Log in to the {route ? form.title : shortName} application portal.</li>
          {livePhoto ? (
            <li>
              Take the live photo when the form asks for it. Upload only the files the form asks for
              {signature ? ", such as the signature" : ""}.
            </li>
          ) : (
            <li>Upload these files where the form asks for photo{signature ? " and signature" : ""}.</li>
          )}
          {needsNameDate && (
            <li>Check the photo shows your name and the photo date below it — this exam requires both.</li>
          )}
          <li>
            Check that your form still asks for{" "}
            <span className="font-mono text-[14px]">{livePhoto ? sigKbText(spec) : photoKbText(spec)}</span> for the{" "}
            {livePhoto ? "signature" : "photo"}. Limits can change.
          </li>
        </ol>
      </div>

      {/* Many forms also ask for certificates under a KB limit. */}
      <DocumentsPdfStep />

      <Button variant="outline" size="sm" onClick={onReset}>
        <RotateCcw className="h-4 w-4" /> Prepare another exam
      </Button>
      <ToolLimitationsNotice
        summary="Checks measurable file properties such as dimensions and file size. The kit does not judge every visual photo or signature rule, and it cannot tell you whether the form will accept the files — verify the current application instructions on the official portal."
        canCheck={["Generated photo and signature file sizes", "File format and pixel size of each file"]}
        cannotCheck={[
          "If it is really you, how old the photo is, your expression, or whose signature it is",
          "Rules your notice adds beyond KB, pixel size and format",
          "The portal or reviewing authority’s final decision",
        ]}
      />
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
        Everything was processed in your browser — nothing was uploaded.
      </p>
    </div>
  );
}
