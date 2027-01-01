/**
 * The KB size of the last photo downloaded from the photo resizer, on this device only: a
 * number, nothing about the photo. A returning visitor usually needs the same form's size.
 * Guarded like lib/recentTools: private mode throws on localStorage access.
 */

const KEY = "ep:last-kb";
const MAX_KB = 100_000;

export function rememberLastSize(kb: number): void {
  try {
    localStorage.setItem(KEY, String(kb));
  } catch {
    /* private mode / storage full: the size just isn't offered next time */
  }
}

export function lastSizeKb(): number | null {
  try {
    const kb = Number(localStorage.getItem(KEY));
    return Number.isInteger(kb) && kb >= 5 && kb <= MAX_KB ? kb : null;
  } catch {
    return null;
  }
}
