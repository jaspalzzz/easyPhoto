/**
 * Tells a lost connection from a bad file. Tools fetch parts of themselves on
 * first use; when that fails, saying "we couldn't read this photo" sends the
 * visitor looking for a fault in a photo that is fine.
 */
export const CONNECTION_LOST =
  "The tool couldn't finish loading. Check your connection and try again. This isn't a problem with your file.";

const LOAD_FAILURE =
  /ChunkLoadError|Loading (CSS )?chunk|dynamically imported module|Importing a module script failed|Failed to fetch|NetworkError|Load failed|network error|load the HEIC converter/i;

export function isConnectionError(error: unknown): boolean {
  if (error instanceof Error) return LOAD_FAILURE.test(`${error.name} ${error.message}`);
  return typeof error === "string" && LOAD_FAILURE.test(error);
}
