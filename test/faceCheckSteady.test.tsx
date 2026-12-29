/**
 * The face check's box grew when its finding landed, about a second after the
 * photo on a phone, and pushed the photo tool down: 0.04-0.07 layout shift on
 * /exam-requirements/upsc/ (preview of the 24 Dec release, 12 Dec 2026).
 */
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { measure } = vi.hoisted(() => ({ measure: vi.fn() }));
vi.mock("@/lib/measureFace", () => ({ measureFace: measure }));

import { renderToStaticMarkup } from "react-dom/server";
import { ComplianceReceipt } from "@/components/site/ComplianceReceipt";
import { FaceCoverageCheck } from "@/components/tools/FaceCoverageCheck";
import { PORTAL_PRESETS } from "@/lib/portalPresets";
import { faceReceiptCheck, type FaceCoverageRule } from "@/lib/faceCoverage";

const source = { image: {}, size: { width: 1000, height: 1000 }, url: "blob:x", file: new File([], "a.jpg") } as never;
let box: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const UPSC = { min: 0.75, authority: "UPSC", refusalsPublished: true };
const show = async (rule: FaceCoverageRule = UPSC) => {
  await act(async () =>
    root.render(
      <FaceCoverageCheck source={source} rule={rule} crop={null} onCropChange={() => {}} onFinding={() => {}} />,
    ),
  );
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
};

beforeEach(() => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  measure.mockReset();
});

describe("the face check says only what the authority says", () => {
  const cutOff = { state: "measured", coverage: 0.9, cut: true, faces: 1, head: { left: -200, top: 0, right: 900, bottom: 950 } };

  it("tells UPSC applicants what UPSC refuses", async () => {
    measure.mockResolvedValue({ state: "noFace" });
    await show();
    expect(box.textContent).toContain("couldn't find a face in this photo, and UPSC's form refuses photos where it can't detect one. Use a front-facing photo");
    measure.mockResolvedValue(cutOff);
    act(() => root.unmount());
    root = createRoot(box);
    await show();
    expect(box.textContent).toContain("UPSC refuses photos where the face is too close");
  });

  it("claims no refusal for NTA, which publishes none", async () => {
    const nta = PORTAL_PRESETS.nta.faceCoverage!;
    measure.mockResolvedValue({ state: "noFace" });
    await show(nta);
    expect(box.textContent).toContain("couldn't find a face in this photo. Use a front-facing photo");
    expect(box.textContent).not.toContain("refuse");
    measure.mockResolvedValue(cutOff);
    act(() => root.unmount());
    root = createRoot(box);
    await show(nta);
    expect(box.textContent).toContain("Your head looks cut off at the side of the photo. Use one that shows your whole head");
    expect(box.textContent).not.toContain("refuse");
  });
});

describe("the face check holds its height", () => {
  it("reserves the finding's sentence and a button row while it checks", async () => {
    measure.mockReturnValue(new Promise(() => {}));
    await show();
    const status = box.querySelector('[role="status"]')!;
    expect(status.textContent).toContain("Checking how much of the photo your face fills");
    const shadow = status.querySelector('p[aria-hidden="true"].invisible')!;
    expect(shadow.textContent).toBe("Your face fills about 00% of the photo. UPSC asks for 75% or more.");
    expect(status.querySelector('div[aria-hidden="true"].h-8')).not.toBeNull();
  });

  it("keeps the button row's space when the face meets the rule", async () => {
    // A centred face, about 90% of the photo: nothing to offer, no button.
    measure.mockResolvedValue({ state: "measured", coverage: 0.9, cut: false, faces: 1, head: { left: 50, top: 50, right: 950, bottom: 950 } });
    await show();
    const status = box.querySelector('[role="status"]')!;
    expect(status.textContent).toContain("Your face fills about");
    expect(status.querySelector("button")).toBeNull();
    expect(status.querySelector('div[aria-hidden="true"].h-8')).not.toBeNull();
  });
});

it("the receipt's face line holds the length of its usual result while it checks", () => {
  const line = faceReceiptCheck({ state: "checking" }, 0.75);
  const html = renderToStaticMarkup(<ComplianceReceipt requirement="UPSC" checks={[line]} />);
  expect(html).toContain("still checking…");
  expect(html).toMatch(/<span aria-hidden="true" class="invisible[^"]*">✗ about 00% of the photo \(needs 75% or more\)<\/span>/);
});

it.each([
  ["no face", { state: "noFace" } as const],
  ["cut off", { state: "measured", coverage: 0.5, cut: true, faces: 1 } as const],
  ["couldn't check", { state: "unavailable" } as const],
  ["measured", { state: "measured", coverage: 0.4, cut: false, faces: 1 } as const],
])("the receipt's face line keeps the same held length once it ends as %s", (_n, finding) => {
  // A short result dropped the line from two lines to one at 600 px: 0.09-0.10
  // layout shift (review of f1332bb, 12 Dec 2026).
  expect(faceReceiptCheck(finding, 0.75).holds).toBe(faceReceiptCheck({ state: "checking" }, 0.75).holds);
});

it("the receipt holds its heading's height while a check can still change it", () => {
  const html = renderToStaticMarkup(
    <ComplianceReceipt requirement="UPSC" checks={[faceReceiptCheck({ state: "checking" }, 0.75)]} />,
  );
  for (const h of ["Review the marked UPSC measurements", "No measurable issues detected for UPSC"]) {
    expect(html).toContain(`<span aria-hidden="true" class="invisible col-start-1 row-start-1">${h}</span>`);
  }
  const plain = renderToStaticMarkup(
    <ComplianceReceipt requirement="SSC" checks={[{ label: "File size", value: "20 KB", ok: true }]} />,
  );
  expect(plain).not.toContain("invisible");
});
