import { getTool } from "@/lib/toolsCatalog";
import { PORTAL_PRESETS } from "@/lib/portalPresets";
import { examPagePath, EXAM_KIT_PATH } from "@/lib/specRegistry";

export interface RecentEntry {
  href: string;
  label: string;
}

/** Resolve a recorded tool name to a link + label, or null if unknown. */
function resolve(name: string): RecentEntry | null {
  // Exam form-resizers record as "form-resizer-<portal>" — the highest-value
  // return destination (the user's OWN exam).
  if (name.startsWith("form-resizer-")) {
    const id = name.slice("form-resizer-".length);
    const spec = PORTAL_PRESETS[id];
    if (!spec) return null;
    // The exam page embeds the same resizer; /tools/form-resizer/ is a
    // retired, host-redirected route (several to the generic hub).
    // An exam whose page was retired or hidden is still in the Exam Kit.
    const examPage = examPagePath(id);
    return examPage
      ? { href: `${examPage}#resizer`, label: `${spec.name.split(" (")[0]} resizer` }
      : { href: EXAM_KIT_PATH, label: "Exam Application Kit" };
  }
  const tool = getTool(name);
  // Retired tools (ready: false) only survive as redirects; don't send a
  // returning user back into their stale in-app page.
  if (!tool || !tool.ready) return null;
  return { href: `/tools/${tool.slug}/`, label: tool.title };
}

/** Links for the names in lib/recentTools.ts, newest first, each page once. */
export function recentToolLinks(names: string[]): RecentEntry[] {
  return names
    .map(resolve)
    .filter((e): e is RecentEntry => e !== null)
    // Two exams without a page both resolve to the Exam Kit: show it once.
    .filter((e, i, all) => all.findIndex((o) => o.href === e.href) === i)
    .slice(0, 3);
}
