/**
 * The one import() of the face finder for what is loaded later. Each import() is a file of
 * its own to the browser: the finder fetched as soon as an exam was chosen was asked for
 * again when the photo came, and a line that had dropped by then left the head unfound
 * (30 Dec 2026).
 */
export const loadFaceDetection = () => import("@/lib/faceDetection");
