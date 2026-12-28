/**
 * The crop box's height, as --crop-h. On a short screen it is what is left once the
 * header, the hint, the zoom buttons and "Use this crop" have their room, 160 px clear
 * of the bottom: the anchor ad covered that button at 360 × 640 (28 Dec 2026).
 */
export const CROP_H =
  "[--crop-h:min(420px,55vh)] supports-[height:100svh]:[--crop-h:max(180px,min(420px,55vh,100svh_-_404px))]";
