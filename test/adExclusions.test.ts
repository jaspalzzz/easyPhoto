import nextConfig from "../next.config.mjs";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ISOLATED_PATHS,
  isAdSenseExcludedPath,
  isIsolatedPath,
  isPrivateAdFreePath,
} from "@/lib/adExclusions";
import { HINGLISH_SLUGS } from "@/lib/hinglishPages";
import { MAKER_PAGES } from "@/lib/makerPages";
import { READY_TOOLS, categoryOf } from "@/lib/toolsCatalog";

/**
 * The ad policy (owner decision, 14 Oct 2026, option B): ads may run on
 * articles, guides, exam pages and photo tools; never on private pages (ID
 * documents, PDFs, text recognition, legal pages: the privacy-policy promise),
 * never on the AI pages that send COEP (ad frames can't load there), and never
 * on noindexed duplicates or embeds.
 */

const APP_DIR = path.join(process.cwd(), "app");
/** Not a page: the background engine's worker scripts, which its pages need sent with COEP. */
const ENGINE_RULE = "/_next/static/media/ort.*";
const HEADERS = fs.readFileSync(path.join(process.cwd(), "public", "_headers"), "utf8");

/** Paths whose rule in public/_headers sets Cross-Origin-Embedder-Policy. */
function coepRules(): string[] {
  const rules: string[] = [];
  let current: string | null = null;
  for (const line of HEADERS.split("\n")) {
    if (/^\S/.test(line) && !line.startsWith("#")) current = line.trim();
    else if (current && /^\s+Cross-Origin-Embedder-Policy:/.test(line)) rules.push(current);
  }
  return rules;
}

function matches(rule: string, route: string): boolean {
  const re = new RegExp(`^${rule.split("*").map((p) => p.replace(/[.?+^$()[\]{}|\\/]/g, "\\$&")).join(".*")}$`);
  return re.test(route);
}

describe("ad policy: private pages stay ad-free", () => {
  it("covers every PDF, document and text-recognition tool", () => {
    const privateCategories = new Set(["pdf", "document", "ocr"]);
    const missing = READY_TOOLS.filter((t) => privateCategories.has(categoryOf(t.slug)?.slug ?? ""))
      .map((t) => `/tools/${t.slug}/`)
      .filter((route) => !isPrivateAdFreePath(route));
    expect(missing).toEqual([]);
  });

  it("covers ID documents, PAN and the legal pages", () => {
    for (const route of [
      "/unlock-aadhaar-pdf/",
      "/aadhaar-photo/",
      "/exam-requirements/pan/",
      "/privacy/",
      "/terms/",
      "/disclaimer/",
      "/contact/",
      "/about/",
    ]) {
      expect(isPrivateAdFreePath(route), route).toBe(true);
      expect(isAdSenseExcludedPath(route), route).toBe(true);
    }
  });
});

describe("ad policy: AI pages are isolated, and public/_headers agrees", () => {
  it("isolates every page that mounts the background-removal engine or hands a photo to it", () => {
    const AI_IMPORT =
      /@\/components\/(?:tool\/PhotoTool|tools\/(?:BackgroundRemovalTool|WhiteBackgroundTool)|site\/HeroStarter)/;
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (entry.name === "page.tsx" && AI_IMPORT.test(fs.readFileSync(file, "utf8"))) {
          const rel = path.relative(APP_DIR, file).replace(/\\/g, "/").replace(/\/?page\.tsx$/, "");
          const routes =
            rel === "[maker]" ? MAKER_PAGES.map((m) => `/${m.slug}/`) : [rel ? `/${rel}/` : "/"];
          offenders.push(...routes.filter((r) => !isIsolatedPath(r) && !HINGLISH_SLUGS.includes(r.slice(1, -1))));
        }
      }
    };
    walk(APP_DIR);
    expect(offenders).toEqual([]);
  });

  it("sends COEP on exactly the isolated pages", () => {
    const rules = coepRules();
    expect(rules).not.toContain("/*");
    const uncovered = ISOLATED_PATHS.filter((route) => !rules.some((rule) => matches(rule, route)));
    expect(uncovered).toEqual([]);
    // Every COEP rule must describe an isolated page, so no ad page loses its ads.
    const strays = rules.filter((rule) => rule !== ENGINE_RULE && !ISOLATED_PATHS.some((route) => matches(rule, route)));
    expect(strays).toEqual([]);
  });

  it("sends the engine's worker scripts with COEP, under a name no browser has saved", () => {
    // Without the header an isolated page blocks the worker, and background removal
    // failed on phones without 16-bit WebGPU (14 Oct to 29 Dec 2026).
    expect(coepRules()).toContain(ENGINE_RULE);
    const config = { module: { rules: [] as Array<{ test: RegExp; generator: { filename: string } }> } };
    (nextConfig as unknown as { webpack: (c: typeof config) => unknown }).webpack(config);
    const rule = config.module.rules.find((r) => r.test.test("/node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs"));
    const served = "/_next/" + rule!.generator.filename.replace("[name]", "ort.webgpu.bundle.min");
    expect(served).toContain(".w1.");
    expect(served.startsWith(ENGINE_RULE.slice(0, -1))).toBe(true);
    expect(rule!.test.test("/node_modules/pdfjs-dist/build/pdf.worker.min.mjs")).toBe(false);
  });

  it("sends no site-wide cross-origin isolation", () => {
    const siteWide = HEADERS.split(/\n(?=\S)/).find((block) => block.startsWith("/*\n"));
    expect(siteWide).toBeDefined();
    expect(siteWide).not.toMatch(/Cross-Origin-(?:Embedder|Opener)-Policy/);
  });
});

describe("ad policy: the passport hub carries ads (owner, 3 Dec 2026)", () => {
  it("is not isolated and may request ads; the visa hub and the makers stay isolated", () => {
    expect(isIsolatedPath("/passport-photo/")).toBe(false);
    expect(isAdSenseExcludedPath("/passport-photo/")).toBe(false);
    expect(isIsolatedPath("/visa-photo/")).toBe(true);
    expect(isIsolatedPath("/india-passport-photo-maker/")).toBe(true);
  });

  it("places the passport ads only on the passport hub, below the fold", () => {
    const passport = fs.readFileSync(path.join(APP_DIR, "passport-photo", "page.tsx"), "utf8");
    const visa = fs.readFileSync(path.join(APP_DIR, "visa-photo", "page.tsx"), "utf8");
    expect(passport).toMatch(/\bwithAds\b/);
    expect(visa).not.toMatch(/\bwithAds\b/);
    const landing = fs.readFileSync("components/site/DocPhotoLanding.tsx", "utf8");
    // The hero carries one unit only, on every screen (4 Dec 2026): after the
    // maker and its trust points, so never right under the upload button.
    const hero = landing.slice(landing.indexOf("<Breadcrumbs"), landing.indexOf('{withAds && <AdSlot placement="passport-mid"'));
    expect(hero.match(/<AdSlot/g)).toHaveLength(1);
    expect(hero).toMatch(/\{withAds && <AdSlot placement="passport-hero"/);
    expect(hero).not.toMatch(/hidden lg:block">\s*<AdSlot/);
    expect(hero.indexOf("<HeroStarter")).toBeLessThan(hero.indexOf("<AdSlot"));
    expect(hero.indexOf("HERO_TRUST.map")).toBeLessThan(hero.indexOf("<AdSlot"));
  });
});

describe("ad policy: ads may run where most visitors land", () => {
  it("allows the photo tools, signature tools and exam pages", () => {
    for (const route of [
      "/tools/resize-kb/",
      "/tools/sign-image/",
      "/tools/photo-signature-merge/",
      "/tools/photo-with-name-date/",
      "/tools/signature-resize/",
      "/exam-requirements/ssc/",
      "/exam-requirements/voter-id/",
      "/blog/how-to-take-a-passport-photo-at-home/",
    ]) {
      expect(isAdSenseExcludedPath(route), route).toBe(false);
    }
  });

  it("keeps noindexed duplicates and embeds ad-free", () => {
    for (const slug of HINGLISH_SLUGS) expect(isAdSenseExcludedPath(`/${slug}/`)).toBe(true);
    expect(isAdSenseExcludedPath("/embed/exam-spec/ssc/")).toBe(true);
    expect(isAdSenseExcludedPath("/exam-resizer/ssc-cgl/")).toBe(true);
    expect(isAdSenseExcludedPath("/tools/form-resizer/ssc/")).toBe(true);
  });
});
