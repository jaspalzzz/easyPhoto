"use client";

import * as React from "react";
import { inkAdvice, maybeSideways, type KitAsset, type KitForm } from "@/lib/examPackage";
import {
  closerCropTarget,
  coveragePercent,
  planCloserCrop,
  type Box,
  type CropRect,
  type FaceCoverageRule,
} from "@/lib/faceCoverage";
import type { MeasuredFace } from "@/lib/measureFace";
import { KitNotice } from "./ExamPackageStep";

/** The face in the finished photo, or that it is still being measured. */
export type KitFace = MeasuredFace | { state: "checking" };

/** What to know about the finished photo before going on. */
export function PhotoNotes({
  photo,
  rule,
  face,
  onCrop,
}: {
  photo: KitAsset;
  rule?: FaceCoverageRule;
  face: KitFace;
  onCrop: (crop: CropRect) => void;
}) {
  const { lateCrop } = photo;
  return (
    <>
      {photo.face === "missing" && (
        <KitNotice>
          We couldn&apos;t find one clear face. Check the picture: if your whole head isn&apos;t showing, turn it or adjust
          the crop.
        </KitNotice>
      )}
      {photo.face === "unchecked" && (
        <KitNotice>
          We couldn&apos;t check where your face is. Check the picture: if your whole head isn&apos;t showing, adjust the
          crop.
        </KitNotice>
      )}
      {photo.face === "late" && lateCrop && (
        <KitNotice action="Crop to the face" onAction={() => onCrop(lateCrop)}>
          The picture was cut before we found the face. Check the picture before you use it.
        </KitNotice>
      )}
      {rule && <FaceShare photo={photo} rule={rule} face={face} onCrop={onCrop} />}
    </>
  );
}

/** A box in the finished photo, in the pixels of the picture it was made from. */
function inPicture(head: Box, { cut, width, height }: KitAsset, size: { width: number; height: number }): Box {
  const part = cut ?? { x: 0, y: 0, ...size };
  const kx = part.width / width;
  const ky = part.height / height;
  return {
    left: part.x + head.left * kx,
    right: part.x + head.right * kx,
    top: part.y + head.top * ky,
    bottom: part.y + head.bottom * ky,
  };
}

/** For exams that publish how much of the photo the face must fill, with the closer crop. */
function FaceShare({
  photo,
  rule: { min, authority, refusalsPublished },
  face,
  onCrop,
}: {
  photo: KitAsset;
  rule: FaceCoverageRule;
  face: KitFace;
  onCrop: (crop: CropRect) => void;
}) {
  if (face.state === "checking") {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Checking how much of the photo your face fills…
      </p>
    );
  }
  if (face.state === "unavailable") {
    return (
      <KitNotice>
        We couldn&apos;t check the face size on this device. Make sure your face fills most of the photo, with both ears
        showing.
      </KitNotice>
    );
  }
  if (face.state === "noFace") {
    return (
      <KitNotice>
        We couldn&apos;t find a face in this photo
        {refusalsPublished && `, and ${authority}'s form refuses photos where it can't detect one`}. Use a front-facing
        photo with both ears showing and no dark glasses.
      </KitNotice>
    );
  }
  if (face.faces > 1) return <KitNotice>More than one face is in the photo. Use a photo of just you.</KitNotice>;
  if (face.cut) {
    return (
      <KitNotice>
        Your head looks cut off at the side of the photo. Adjust the crop, or use a photo that shows your whole head and
        both ears.
      </KitNotice>
    );
  }
  const share = `Your face fills about ${coveragePercent(face.coverage)} of the photo. ${authority} asks for ${coveragePercent(min)} or more.`;
  if (face.coverage >= min) return <p className="text-sm text-muted-foreground">{share}</p>;
  const { size } = photo.from.picture;
  const turnedSize = photo.from.turns % 2 ? { width: size.height, height: size.width } : size;
  const closer = planCloserCrop(
    inPicture(face.head, photo, turnedSize),
    turnedSize.width,
    turnedSize.height,
    closerCropTarget(min),
  );
  return closer ? (
    <KitNotice action="Crop closer" onAction={() => onCrop(closer)}>
      {share}
    </KitNotice>
  ) : (
    <KitNotice>
      {share} This photo can&apos;t be cropped closer without cutting your head. Take one with the camera closer to your
      face.
    </KitNotice>
  );
}

/** What to know about the finished signature before going on. */
export function SignatureNotes({
  signature,
  form,
  onTurn,
}: {
  signature: KitAsset;
  form: KitForm;
  onTurn: () => void;
}) {
  if (signature.looksLikePhoto) {
    return (
      <KitNotice>
        This looks like a photo, not a signature. Sign on plain white paper, take a photo of it and choose that.
      </KitNotice>
    );
  }
  const ink = inkAdvice(form.spec, signature);
  const asks = ink && `${form.shortName}: sign in ${[...ink.asks].reverse().join(" or ")} ink.`;
  return (
    <>
      {maybeSideways(signature) && (
        <KitNotice action="Turn it" onAction={onTurn}>
          Is your signature sideways?
        </KitNotice>
      )}
      {signature.strayMarks && (
        <KitNotice>
          Something besides your signature is in the picture. Crop your photo to the paper and choose it again.
        </KitNotice>
      )}
      {ink?.looks && (
        <KitNotice>
          {asks} This looks {ink.looks}. Sign again with a {ink.asks[0]} pen.
        </KitNotice>
      )}
      {signature.faint && <KitNotice>Your signature looks faint. For a clearer one, sign with a dark pen.</KitNotice>}
      {form.blackInk && (
        <p className="text-sm text-muted-foreground">
          {form.route?.label} asks for a black-and-white signature, so the ink is made black.
        </p>
      )}
      {ink && !ink.looks && <p className="text-sm text-muted-foreground">{asks}</p>}
    </>
  );
}
