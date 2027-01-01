import { inkColourOf, type InkColour } from "@/lib/inkColour";
import {
  getContentBBox,
  SIGNATURE_CLEAN_DEFAULTS,
  signatureUploadTrim,
  whiteToTransparent,
  type BBox,
  type TransparentOptions,
} from "@/lib/signature";
import { cutPaleInk, FAINT_ALPHA, readInk } from "@/lib/signatureInk";
import { hasStrayMarks, isSideways, sceneOf, whitenScene, type SignatureScene } from "@/lib/signatureScene";

/**
 * A signature photo, read once: its paper made white and the table round it
 * gone. Loaded only when there is a photo. Cut the ink out of it as often as
 * the settings change.
 */
export interface SignatureReading {
  /** No ink was found on the paper. */
  empty: boolean;
  /** The ink was hard to see before it was made stronger. */
  faint: boolean;
  /** Thin strokes were cut through; a closer photo would keep them. */
  strokesLost: boolean;
  /** It shows a person or a thing, not ink on paper. */
  looksLikePhoto: boolean;
  /** The ink on a see-through background, the size of the picture. */
  cut: (opts?: TransparentOptions) => HTMLCanvasElement;
  /** The colour of ink that `cut` gave; null when it isn't clear. */
  colourOf: (ink: HTMLCanvasElement) => InkColour | null;
  /** Whether something besides the signature is left in the part of the ink kept. */
  strayMarksIn: (ink: HTMLCanvasElement, box: BBox) => boolean;
  /** Whether the ink, trimmed, seems to lie on its side. `copies`: how many signatures the exam wants on the sheet. */
  sideways: (trimmed: HTMLCanvasElement, copies?: number) => boolean;
}

type Picture = HTMLImageElement | HTMLCanvasElement;

export function readSignature(image: Picture, size: { width: number; height: number }): SignatureReading {
  const scene = sceneOf(image, size);
  const reading = readScene(image, size, scene);
  // Nothing on what looked like the sheet: it was not a table after all.
  return reading.empty && scene.table ? readScene(image, size, { ...scene, table: undefined }) : reading;
}

function readScene(image: Picture, size: { width: number; height: number }, scene: SignatureScene): SignatureReading {
  const paper = whitenScene(image, size, scene);
  const usual = whiteToTransparent(paper, SIGNATURE_CLEAN_DEFAULTS);
  const { pale, strokesLost } = readInk(usual, (opts) => whitenScene(image, size, scene, opts));
  return {
    empty: !!pale && !getContentBBox(cutPaleInk(pale), signatureUploadTrim(size.width, size.height)),
    faint: !!pale && pale.strength < FAINT_ALPHA,
    strokesLost,
    looksLikePhoto: scene.kind === "photo",
    cut: (opts = {}) => {
      const cut = { ...SIGNATURE_CLEAN_DEFAULTS, ...opts };
      // Once the visitor sets the strength themself, it is theirs.
      const own =
        cut.threshold !== SIGNATURE_CLEAN_DEFAULTS.threshold || cut.softness !== SIGNATURE_CLEAN_DEFAULTS.softness;
      return pale && !own ? cutPaleInk(pale, cut) : whiteToTransparent(paper, cut);
    },
    colourOf: (ink) => inkColourOf(ink, scene.paper),
    strayMarksIn: (ink, box) => hasStrayMarks(ink, box, !!scene.table),
    sideways: isSideways,
  };
}
