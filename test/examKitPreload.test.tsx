/**
 * After the exam was chosen two pieces of the photo maker were still fetched one after the
 * other once the photo was in: seconds of waiting on a slow phone (30 Dec 2026).
 */
import { readdirSync, readFileSync } from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fetched = vi.hoisted(() => [] as string[]);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {} }),
  usePathname: () => "/tools/exam-package/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/examPackageMake", () => { fetched.push("maker"); return {}; });
vi.mock("pica", () => { fetched.push("resizer"); return { default: () => ({}) }; });
vi.mock("@/lib/measureFace", () => { fetched.push("face size"); return {}; });
vi.mock("@/lib/signatureRead", () => { fetched.push("signature"); return {}; });
vi.mock("@/lib/headBox", () => ({ preloadFaceFinder: async () => {} }));

import { ExamPackageTool } from "@/components/tools/ExamPackageTool";

it("fetches all the file maker needs with the exam, before a photo is chosen", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  await act(async () => root.render(<ExamPackageTool />));
  expect(fetched).toEqual([]);
  // The one exam here that checks the size of the face.
  const upsc = [...box.querySelectorAll("button")].find((b) => b.textContent!.startsWith("UPSC"))!;
  await act(async () => upsc.click());
  await vi.waitFor(() => expect([...fetched].sort()).toEqual(["face size", "maker", "resizer", "signature"]));
  await act(async () => root.unmount());
  box.remove();
});

// Two import()s are two files to the browser: the one fetched ahead wasn't the one asked for with the photo.
it("fetches the face finder in one place, so what was fetched ahead is what is used", () => {
  const importing = readdirSync("lib").filter((f) => f.endsWith(".ts") && readFileSync(`lib/${f}`, "utf8").includes('import("@/lib/faceDetection")'));
  expect(importing).toEqual(["loadFaceDetection.ts"]);
});
