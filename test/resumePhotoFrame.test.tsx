/**
 * A resume photo shows the shoulders. With the passport's head size (80 to 85% of the
 * frame) the face filled the picture and the hair was cut at both sides (29 Dec 2026).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { CountrySpec } from "@/lib/countrySpecs";

const seen = vi.hoisted(() => ({ spec: undefined as unknown }));
vi.mock("@/components/tool/PhotoTool", () => ({
  PhotoTool: ({ spec }: { spec: unknown }) => {
    seen.spec = spec;
    return null;
  },
}));

import Page from "@/app/tools/resume-photo/page";

it("leaves room for the shoulders in the same 35 x 45 mm frame", () => {
  renderToStaticMarkup(<Page />);
  const spec = seen.spec as CountrySpec;
  expect(spec.headPercentOfFrame).toBeUndefined();
  expect(spec.headHeightMm!.max / 45).toBeLessThan(0.65);
  expect(spec.headHeightMm!.min / 45).toBeGreaterThan(0.5);
  expect(spec.digital.pxMin).toBeUndefined();
});
