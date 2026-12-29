/**
 * Recently-used tools — the ethical return-visit mechanic that fits a
 * no-account product: a small localStorage list (tool slugs only, no user
 * data, no images) so a returning applicant lands one tap from the resizer
 * they used last week. Guarded everywhere: Safari private mode throws on
 * localStorage access.
 */

const KEY = "ep:recent-tools";
const MAX = 4;

/**
 * Runs right after the empty row while the home page is still arriving, before
 * anything is drawn: marks it when this visitor has recent tools, so home.css
 * keeps its place. The links come later and pushed the upload box down under the
 * finger.
 */
export const RECENT_TOOLS_SCRIPT =
  `try{var r=JSON.parse(localStorage.getItem("${KEY}"));if(r&&r.length)document.currentScript.previousElementSibling.dataset.kept=""}catch(e){}`;

export function recordRecentTool(slug: string): void {
  try {
    const list = getRecentTools().filter((s) => s !== slug);
    list.unshift(slug);
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* private mode / storage full — feature silently off */
  }
}

/** For a list whose tools have all gone: the home page keeps no place for it next time. */
export function clearRecentTools(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}

export function getRecentTools(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((s) => typeof s === "string")
      : [];
  } catch {
    return [];
  }
}
