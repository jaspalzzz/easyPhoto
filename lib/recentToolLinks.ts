import { getTool } from "@/lib/toolsCatalog";
import { PORTAL_PRESETS } from "@/lib/portalPresets";
import { examPagePath, EXAM_KIT_PATH } from "@/lib/specRegistry";
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { isDeindexed } from "@/lib/deindexed";
import { getMakerPage, labelWithDoc } from "@/lib/makerPages";

export interface RecentEntry {
  href: string;
  label: string;
}

const PASSPORT_HUB: RecentEntry = { href: "/passport-photo/", label: "Passport Photo Maker" };

/** Photo makers outside lib/makerPages.ts. */
const PHOTO_PAGES: Readonly<Record<string, string>> = {
  "/baby-passport-photo/": "Baby Passport Photo",
  "/canada-passport-photo/": "Canada Visa Photo Maker",
  "/schengen-visa-photo/": "Schengen Visa Photo Maker",
};

/** Signature Crop goes by another name in our counts than in its address. */
const SLUG_OF: Readonly<Record<string, string>> = { "signature-manual-crop": "signature-crop" };

/** A photo maker, from the page it was used on. */
function makerLink(page: string): RecentEntry | null {
  if (isDeindexed(page)) return null;
  if (PHOTO_PAGES[page]) return { href: page, label: PHOTO_PAGES[page] };
  const tool = page.match(/^\/tools\/([^/]+)\/$/)?.[1];
  if (tool) return resolve(tool);
  const maker = getMakerPage(page.slice(1, -1));
  if (!maker) return null;
  const document = labelWithDoc(COUNTRY_SPECS[maker.countryId].label, maker.kind, maker.kind === "visa" ? "Visa" : "Passport");
  return { href: page, label: `${document} Photo Maker` };
}

/** Resolve a recorded tool name to a link + label, or null if unknown. */
function resolve(name: string): RecentEntry | null {
  if (name.startsWith("/")) return makerLink(name);
  // The maker for Indian forms, on the passport page; and every maker until 30 Dec 2026.
  if (name === "form-photo" || name === "passport-photo") return PASSPORT_HUB;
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
  const tool = getTool(SLUG_OF[name] ?? name);
  // Retired tools (ready: false) only survive as redirects; don't send a
  // returning user back into their stale in-app page.
  if (!tool || !tool.ready) return null;
  return { href: `/tools/${tool.slug}/`, label: tool.title };
}

const SHOWN = 3;

/**
 * Links for the names in lib/recentTools.ts, newest first, each page once. The
 * visitor's last exam keeps a place: that is what most of them come back for.
 */
export function recentToolLinks(names: string[]): RecentEntry[] {
  const links = names
    .map(resolve)
    .filter((e): e is RecentEntry => e !== null)
    // Two exams without a page both resolve to the Exam Kit: show it once.
    .filter((e, i, all) => all.findIndex((o) => o.href === e.href) === i);
  const row = links.slice(0, SHOWN);
  const exam = links.find((e) => e.href.startsWith("/exam-requirements/"));
  if (exam && !row.includes(exam)) row[SHOWN - 1] = exam;
  return row;
}
