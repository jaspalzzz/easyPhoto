/**
 * Until 29 Dec 2026 every page downloaded all exam and country rules (about
 * 50 KB) to print a tool count in the menu and to be ready for a search nobody
 * had opened. lib/portalPresets.ts is the heavy part: a page may only ship it
 * when its tool needs it before the first tap.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const ENDINGS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? path.join(ROOT, spec.slice(2))
    : spec.startsWith(".") ? path.join(path.dirname(from), spec) : null;
  if (!base) return null;
  const file = ENDINGS.map((e) => base + e).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
  return file && /\.tsx?$/.test(file) ? file : null;
}

/** Files a module brings with it: not type-only imports, not import("…") on demand. */
function imports(file: string): string[] {
  const src = fs.readFileSync(file, "utf8").replace(/import type[^;]+;/g, "");
  return [...src.matchAll(/^(?:import|export)\s+(?:([^"';]+?)\s+from\s+)?["']([^"']+)["']/gm)]
    .filter(([, names]) => !/^\{(\s*type\s+\w+\s*,?)+\s*\}$/.test(names ?? ""))
    .map(([, , spec]) => resolve(file, spec))
    .filter((f): f is string => f !== null);
}

const isClient = (file: string) => /^\s*["']use client["']/.test(fs.readFileSync(file, "utf8"));

/** Everything the browser gets with a page: its client components and all they import. */
function shipped(entry: string): Set<string> {
  const server = new Set<string>();
  const client = new Set<string>();
  const walk = (file: string, inClient: boolean) => {
    const here = inClient || isClient(file);
    const seen = here ? client : server;
    if (seen.has(file)) return;
    seen.add(file);
    imports(file).forEach((f) => walk(f, here));
  };
  walk(path.join(ROOT, entry), false);
  return new Set([...client].map((f) => path.relative(ROOT, f)));
}

describe("exam rules stay out of pages that don't need them at once", () => {
  it.each([
    "app/layout.tsx",
    "app/page.tsx",
    "app/tools/page.tsx",
    "app/tools/resize-kb/page.tsx",
    "app/tools/jpg-to-pdf/page.tsx",
    "app/tools/pdf-compress/page.tsx",
    "app/tools/sign-image/page.tsx",
    "app/[maker]/page.tsx",
  ])("%s", (entry) => {
    const files = shipped(entry);
    expect(files.size).toBeGreaterThan(3);
    expect(files).not.toContain("lib/portalPresets.ts");
  });

  it("sees them where a tool does need them", () => {
    expect(shipped("app/tools/photo-with-name-date/page.tsx")).toContain("lib/portalPresets.ts");
  });
});

// Every byte here waits on a slow phone before the page can be used. The notes are only
// needed once a photo is read: they come with the code that reads it (30 Dec 2026).
it("an exam page fetches the notes about a signature with the photo's reader", () => {
  const files = shipped("app/exam-requirements/[exam]/page.tsx");
  expect(files).toContain("components/tools/SignatureWorkflowTool.tsx");
  expect(files).not.toContain("components/tools/SignatureResultNotes.tsx");
  expect(files).not.toContain("lib/signatureRead.ts");
});
