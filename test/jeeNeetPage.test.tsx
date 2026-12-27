/**
 * /exam-requirements/jee-main-neet/: one joint page with its own route file.
 *
 * It borrows the "nta" settings for its resizer, so the figures printed in its
 * text and the ones the tool works to must be the same, and it must not bring
 * back the retired NTA address or a second copy of itself.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { JeeNeetGuide } from "@/components/site/exam/JeeNeetGuide";
import { metadata } from "@/app/exam-requirements/jee-main-neet/page";
import { isDeindexed } from "@/lib/deindexed";
import { JEE_BULLETIN, JEE_NEET_PAGE, NEET_BULLETIN, NEET_IMPRESSIONS_KB } from "@/lib/jeeNeetPage";
import { PORTAL_KEYS, PORTAL_PRESETS } from "@/lib/portalPresets";
import { examDirectory } from "@/lib/specRegistry";

const spec = PORTAL_PRESETS[JEE_NEET_PAGE.presetId];
const text = renderToStaticMarkup(<JeeNeetGuide />).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("the JEE Main and NEET page", () => {
  it("prints the limits its resizer works to", () => {
    expect([spec.photoMinKb, spec.photoLimitKb, spec.sigMinKb, spec.sigLimitKb]).toEqual([10, 200, 10, 100]);
    for (const band of ["10–200 KB", "10–100 KB"]) {
      expect(text).toContain(band);
      expect(String(metadata.description)).toContain(band);
    }
    expect(text).toMatch(/filling 80% of the picture/);
    expect(spec.faceCoverage).toEqual({ min: 0.8, authority: "NTA" });
  });

  it("does not cut the photo to a shape NTA never published", () => {
    expect(text).toContain("NTA gives no width or height for either file");
    expect([spec.photoWidthPx, spec.photoHeightPx, spec.photoAspectRatio]).toEqual([undefined, undefined, undefined]);
  });

  it("gives an impressions size inside both ranges the NEET bulletin prints", () => {
    for (const [min, max] of [[10, 200], [50, 300]]) {
      expect(NEET_IMPRESSIONS_KB.min).toBeGreaterThanOrEqual(min);
      expect(NEET_IMPRESSIONS_KB.max).toBeLessThanOrEqual(max);
    }
  });

  it("links both bulletins and says which year the NEET figures are from", () => {
    const html = renderToStaticMarkup(<JeeNeetGuide />);
    expect(html).toContain(JEE_BULLETIN.url);
    expect(html).toContain(NEET_BULLETIN.url);
    expect(String(metadata.description)).toContain("NEET UG 2026");
    // Google may read this page for weeks before it can be edited again, so
    // nothing in it may turn false the day NTA publishes the next bulletin.
    expect(text).toContain("Once it is out, follow it wherever it differs from this page");
    expect(text).not.toMatch(/not published|latest one/);
    expect(String(metadata.title)).not.toMatch(/20\d\d/);
  });

  it("tells everyone who needs the identity certificate that they need it", () => {
    expect(text).toMatch(/don't match, or if you prove your identity without Aadhaar, you must upload the certificate/);
  });

  it("keeps the ad below the tool, so the button to it is on a phone's first screen", () => {
    const guide = fs.readFileSync("components/site/exam/JeeNeetGuide.tsx", "utf8");
    const page = fs.readFileSync("app/exam-requirements/jee-main-neet/page.tsx", "utf8");
    expect(guide.indexOf('placement="exam-top"')).toBeGreaterThan(guide.indexOf('id="resizer"'));
    expect(page).not.toContain('placement="exam-top"');
  });

  it("adds one address, not a copy, and leaves the retired NTA page retired", () => {
    expect(PORTAL_KEYS).not.toContain("jee-main-neet");
    expect(isDeindexed(JEE_NEET_PAGE.path)).toBe(false);
    expect(isDeindexed("/exam-requirements/nta/")).toBe(true);
    expect(fs.readFileSync("public/_redirects", "utf8")).toMatch(/^\/exam-requirements\/nta\/ \/exam-requirements\/ 301$/m);
    expect(examDirectory().filter((e) => e.path === JEE_NEET_PAGE.path)).toHaveLength(1);
    expect(examDirectory().some((e) => e.path === "/exam-requirements/nta/")).toBe(false);
  });
});
