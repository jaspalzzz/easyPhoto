/**
 * Site search index + matcher, shared by the inline ToolSearch box and the
 * ⌘K CommandPalette so the two can never drift apart again.
 *
 * Every path here must be a live, directly loadable URL — never a retired
 * route that only exists as a `public/_redirects` rule. Next's client router
 * fetches the RSC payload for the literal path it is given, which a host
 * redirect does not cover, so a retired path renders the 404 page in-app
 * (`/photo-resize-to-20kb/` did exactly that). test/toolSearch.test.ts guards
 * this against `_redirects`.
 */
import { COUNTRY_SPECS } from "@/lib/countrySpecs";
import { MAKER_PAGES } from "@/lib/makerPages";
import { TOOLS_CATALOG } from "@/lib/toolsCatalog";
import { PORTAL_PRESETS } from "@/lib/portalPresets";
import { isDeindexed } from "@/lib/deindexed";
import { JEE_NEET_PAGE } from "@/lib/jeeNeetPage";
import { ALSO_CALLED } from "@/lib/examSearch";
import { EXAM_KIT_PATH, examPagePath, portalCategory } from "@/lib/specRegistry";

export interface SearchItem {
  title: string;
  category: string;
  path: string;
  keywords: string[];
  /** The page's other name, worth as much as the title shown. */
  otherTitle?: string;
}

export interface SearchResult {
  results: SearchItem[];
  total: number;
}

/** KB targets offered as one-tap presets; the tools read them from `?target=`. */
export const PHOTO_KB_PRESETS = [10, 20, 30, 50, 100, 200] as const;
export const SIGNATURE_KB_PRESETS = [10, 20, 50, 100] as const;

/** Names people search for, where the catalog's visible title differs. */
const SEARCH_TITLES: Readonly<Record<string, string>> = {
  "resize-kb": "Photo Resizer in KB",
};

/** What people type for a page whose own words don't say it. Only jobs that page does. */
const ALSO_SEARCHED: Readonly<Record<string, string>> = {
  "resize-kb": "crop",
  "signature-resize": "kb",
  "pdf-compress": "certificate marksheet document",
  "jpg-to-pdf": "certificate marksheet document",
  // One photo serves the passport and the visa form in these countries.
  "us-passport-photo-maker": "usa america visa ds-160 ds160 dv lottery",
  "uk-passport-photo-maker": "visa",
  "australia-passport-photo-maker": "visa",
  "uae-visa-photo-maker": "dubai",
};

export function buildSearchIndex(): SearchItem[] {
  const items: SearchItem[] = [];

  // Exam and maker pages taken out of the index are left out, like every other
  // browsing surface: several are now redirects, and the rest are thin
  // template pages (AdSense "low value content", 1 Nov 2026). Their sizes stay
  // available inside the Exam Application Kit and the photo makers.
  MAKER_PAGES.forEach((maker) => {
    const spec = COUNTRY_SPECS[maker.countryId];
    if (!spec || isDeindexed(`/${maker.slug}/`)) return;
    const docType = maker.kind === "visa" ? "Visa" : "Passport";
    items.push({
      title: `${spec.label} ${docType} Photo Maker`,
      category: "Passport & Visa Specs",
      path: `/${maker.slug}/`,
      keywords: [spec.label, maker.kind, "photo", "spec", maker.countryId, ALSO_SEARCHED[maker.slug] ?? ""],
    });
  });

  // Guides with the maker on them: the maker pages they replaced are gone.
  items.push(
    {
      title: "Canada Passport & Visa Photo",
      category: "Passport & Visa Specs",
      path: "/canada-passport-photo/",
      keywords: ["photo", "maker", "canada"],
    },
    {
      title: "Schengen Visa Photo Maker",
      category: "Passport & Visa Specs",
      path: "/schengen-visa-photo/",
      keywords: ["europe", "france", "germany", "italy", "spain", "netherlands"],
    },
    {
      title: "Baby Passport Photo",
      category: "Passport & Visa Specs",
      path: "/baby-passport-photo/",
      keywords: ["child", "infant", "newborn", "maker"],
    },
  );

  TOOLS_CATALOG.forEach((group) => {
    group.tools.forEach((tool) => {
      if (!tool.ready) return;
      items.push({
        title: SEARCH_TITLES[tool.slug] ?? tool.title,
        category: group.group,
        path: `/tools/${tool.slug}/`,
        keywords: [tool.blurb, tool.slug, ALSO_SEARCHED[tool.slug] ?? ""],
        // "compress image" listed eight other pages above the photo resizer.
        otherTitle: tool.title,
      });
    });
  });

  items.push({
    title: "Image Format Converter (HEIC, PNG, JPG)",
    category: "Image Compressors",
    path: "/convert/",
    keywords: ["photo", "convert", "change", "heic", "heif", "iphone", "webp", "png", "jpg"],
  });

  // The Aadhaar page is a guide, not a catalog tool, so it is listed by hand:
  // without it a search for "aadhaar" finds nothing now that the Aadhaar
  // tools are retired (24 Nov 2026).
  items.push({
    title: "Aadhaar Photo: How to Change It",
    category: "Government Portals",
    path: "/aadhaar-photo/",
    keywords: ["aadhaar", "card", "photo", "update", "uidai"],
  });

  // Every portal key has an /exam-requirements/<key>/ page with the resizer
  // embedded. The old /tools/form-resizer/<key>/ routes are host redirects —
  // several of them to the generic hub, which loses the exam the user asked for.
  // An exam without a page of its own is in the Exam Kit, so that is what the
  // result says and opens. Not visa forms: the photo makers fit those.
  const examWords = ["form", "portal", "resizer", "exam", "photo", "signature"];
  const inKitOnly: SearchItem[] = [];
  Object.entries(PORTAL_PRESETS).forEach(([key, spec]) => {
    const keywords = [key, ...examWords, ALSO_CALLED[key] ?? ""];
    if (!isDeindexed(`/exam-requirements/${key}/`)) {
      items.push({
        title: `${spec.name} Form Resizer`,
        category: "Government Portals",
        path: `/exam-requirements/${key}/`,
        keywords: key === "voter-id" ? [...keywords, "card"] : keywords,
      });
    } else if (!examPagePath(key) && portalCategory(key) !== "visa") {
      inKitOnly.push({
        title: spec.name,
        category: "Opens in the Exam Application Kit",
        path: `${EXAM_KIT_PATH}?exam=${key}`,
        keywords,
      });
    }
  });

  items.push({
    title: `${JEE_NEET_PAGE.name} Form Resizer`,
    category: "Government Portals",
    path: JEE_NEET_PAGE.path,
    keywords: ["jee", "neet", "nta", "form", "resizer", "exam", "photo", "signature", "thumb impression"],
  });

  items.push(...inKitOnly);

  PHOTO_KB_PRESETS.forEach((kb) => {
    items.push({
      title: `Resize Image to ${kb} KB`,
      category: "Image Compressors",
      path: `/tools/resize-kb/?target=${kb}`,
      keywords: ["photo", "image", "resize", "compress", `${kb}kb`, "size", "limit"],
    });
  });

  SIGNATURE_KB_PRESETS.forEach((kb) => {
    items.push({
      title: `Resize Signature to ${kb} KB`,
      category: "Signature Tools",
      path: `/tools/signature-resize/?target=${kb}`,
      keywords: ["signature", "sign", "resize", "compress", `${kb}kb`, "size", "limit", "transparent"],
    });
  });

  return items;
}

/**
 * Common misspellings and shorthand → one canonical word. Applied to both the
 * query and the index, so "jpeg" in a blurb and "jpg" in a query meet.
 */
const SYNONYMS: Readonly<Record<string, string>> = {
  aadhar: "aadhaar",
  adhar: "aadhaar",
  adhaar: "aadhaar",
  bg: "background",
  pic: "photo",
  pics: "photo",
  picture: "photo",
  pictures: "photo",
  photos: "photo",
  img: "image",
  images: "image",
  jpeg: "jpg",
  shrink: "compress",
  reduce: "compress",
  compressor: "compress",
  resizer: "resize",
  resizing: "resize",
  resized: "resize",
  license: "licence",
  adharcard: "aadhaar",
  aadharcard: "aadhaar",
  aadhaarcard: "aadhaar",
  pancard: "pan",
  voterid: "voter",
  increase: "resize",
  enlarge: "resize",
  join: "merge",
  combine: "merge",
  cropping: "crop",
  certificates: "certificate",
  marksheets: "marksheet",
};

/**
 * Filler words people type around the thing they want ("passport size photo",
 * "photo ka size kam kaise kare"). Dropped from the query so they can't veto a
 * match; the remaining words carry its meaning.
 */
const STOPWORDS = new Set([
  "a", "an", "the", "to", "for", "of", "in", "on", "and", "my", "me", "i",
  "how", "do", "online", "free", "maker", "tool", "tools", "size", "add",
  "ka", "ki", "ke", "se", "kaise", "kare", "karein", "kam",
  "under", "below", "within", "less", "than", "upto", "with", "from", "into",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    // "20 kb" / "20-kb" → "20kb" so a spaced size still matches its preset.
    .replace(/(\d+)\s*-?\s*([km]b)\b/g, "$1$2")
    .replace(/\bup to\b/g, "upto")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((t) => SYNONYMS[t] ?? t);
}

/**
 * Query → meaningful, canonicalised tokens. Exported for tests. A query made
 * only of filler words ("size") keeps them rather than becoming empty.
 */
export function queryTokens(query: string): string[] {
  const all = tokenize(query);
  const meaningful = all.filter((t) => !STOPWORDS.has(t));
  return meaningful.length ? meaningful : all;
}

interface PreparedItem {
  item: SearchItem;
  titleWords: string[];
  allWords: string[];
}

// Tokenise each index once, not on every keystroke.
const prepared = new WeakMap<readonly SearchItem[], PreparedItem[]>();

function prepare(index: readonly SearchItem[]): PreparedItem[] {
  let p = prepared.get(index);
  if (!p) {
    p = index.map((item) => {
      const titleWords = [...tokenize(item.title), ...tokenize(item.otherTitle ?? "")];
      return {
        item,
        titleWords,
        allWords: [...titleWords, ...tokenize(item.category), ...item.keywords.flatMap(tokenize)],
      };
    });
    prepared.set(index, p);
  }
  return p;
}

/**
 * A token matches a word when the word starts with it ("remov" → "remover"),
 * or — for tokens long enough not to cause noise — appears anywhere in it
 * ("resize" → "resizer"). Short tokens stay prefix-only so "pan" finds the PAN
 * card and not "japan".
 */
function tokenMatches(token: string, words: readonly string[]): boolean {
  return words.some((w) => w.startsWith(token) || (token.length >= 4 && w.includes(token)));
}

/** Title relevance of one token: a whole-word hit (2) outranks a partial one (1). */
function titleScore(token: string, titleWords: readonly string[]): number {
  if (titleWords.includes(token)) return 2;
  return tokenMatches(token, titleWords) ? 1 : 0;
}

/** A size typed with its unit: "75kb", "2mb". */
const SIZE = /^\d+[km]b$/;

/**
 * Every query token must match somewhere in the item (AND semantics), so an
 * extra word narrows the list instead of emptying it. Title hits rank first —
 * whole words above partial ones ("sign" is the tool "Sign Image", only part
 * of "Signature Check") — then catalog order.
 *
 * When nothing has every word, a size without a page of its own stands for any
 * size ("pdf 200 KB" is Compress PDF to KB). After that, what has the most of
 * the words is shown: one word we don't know used to hide the tool ("No tools
 * match", 30 Dec 2026).
 */
export function searchTools(index: readonly SearchItem[], query: string, limit: number): SearchResult {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return { results: [], total: 0 };

  const matches = (wanted: readonly string[], atLeast: number) => {
    const scored: { item: SearchItem; found: number; score: number; order: number }[] = [];
    prepare(index).forEach(({ item, titleWords, allWords }, order) => {
      const found = wanted.filter((t) => tokenMatches(t, allWords)).length;
      if (found < atLeast) return;
      const score = wanted.reduce((sum, t) => sum + titleScore(t, titleWords), 0);
      scored.push({ item, found, score, order });
    });
    return scored.sort((a, b) => b.found - a.found || b.score - a.score || a.order - b.order);
  };
  const result = (scored: { item: SearchItem }[], total: number): SearchResult => ({
    results: scored.slice(0, limit).map((s) => s.item),
    total,
  });

  const all = matches(tokens, tokens.length);
  if (all.length) return result(all, all.length);

  const anySize = tokens.map((t) => (SIZE.test(t) ? "kb" : t));
  const some = matches(anySize, 1);
  const best = some.filter((s) => s.found === some[0].found);
  // Not every word was found, so the list doesn't ask for one more.
  return result(best, Math.min(best.length, limit));
}
