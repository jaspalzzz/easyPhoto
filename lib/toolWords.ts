/**
 * What the tools say after a visitor has done something, kept in one place so that the
 * same thing is said the same way everywhere. See also lib/loadError.ts (connection
 * lost) and lib/imageType.ts (not a picture).
 */
import { CONNECTION_LOST } from "./loadError";

/**
 * True for no face, for two, and for a head that doesn't fit in the shape. Pass every
 * button beside the photo that can put it right.
 */
export const faceNotFound = (buttons = "Adjust crop") =>
  `We couldn't find one full, clear face. If your whole head isn't in the picture, press ${buttons}.`;
export const FACE_NOT_CHECKED =
  "We couldn't check your face. If your whole head isn't in the picture, press Adjust crop.";
/** Beside the button with these words. */
export const FACE_MAY_BE_CUT = "Your face may be cut off. Press Crop to the face.";
export const HEAD_DOES_NOT_FIT = "Your whole head doesn't fit. Use a photo with more space around your head.";
export const TWO_FACES = "There is more than one face in this photo. Use a photo of one person only.";

/** `refusedBy`: the authority, where it publishes that its form looks for a face. */
export const noFaceForForm = (refusedBy?: string) =>
  `We couldn't find a face.${refusedBy ? ` ${refusedBy} may refuse this photo.` : ""} ` +
  "Look straight at the camera, show both ears and take off dark glasses.";

export const NOT_A_SIGNATURE =
  "This looks like a photo, not a signature. Sign on plain white paper, take a photo of it and choose that.";
export const FAINT_SIGNATURE = "Your signature looks faint. For a clearer one, sign with a dark pen.";

export const FILE_NOT_MADE = "Couldn't make this file. Try again, or use a smaller photo.";
export const PHOTO_NOT_TURNED = "Couldn't turn this photo. Try another photo.";
export const CROP_BOX_FAILED = "The crop box couldn't open. Check your connection and try again.";

/** Both stand above the list of files. */
export const ZIP_NOT_MADE = "Couldn't make the ZIP. Download the files one by one below.";
export const ZIP_NOT_LOADED = `${CONNECTION_LOST} You can also download the files one by one below.`;

/** In the place of Download, above a button that makes the file again. */
export const outOfDate = (changed: "size" | "setting", files: number) =>
  `You changed ${changed === "size" ? "the size" : "a setting"}, so ${files === 1 ? "this file is" : "these files are"} out of date.`;
