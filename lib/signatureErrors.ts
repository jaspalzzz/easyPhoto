/** A signature picture was read but holds no ink. The message is for the visitor. */
export class NoSignatureError extends Error {
  constructor() {
    super("Couldn't find a signature in this image. Use dark ink on plain white paper, photographed straight-on in good light.");
    this.name = "NoSignatureError";
  }
}

/** What to tell the visitor when a signature photo couldn't be used. */
export function signatureErrorMessage(err: unknown): string {
  return err instanceof NoSignatureError
    ? err.message
    : "This signature photo couldn't be opened. Try a JPG or PNG.";
}
