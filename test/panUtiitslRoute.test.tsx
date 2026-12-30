import * as fs from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PortalResizer } from "@/components/tools/PortalResizer";
import { startingCrop } from "@/lib/photoEdit";
import { PORTAL_PRESETS } from "@/lib/portalPresets";

// UTIITSL's scanning specifications, read 10 Dec 2026:
// https://www.myutiitsl.com/panonlineservices/scanSpecification.html
describe("PAN: UTIITSL sizes", () => {
  it("records UTIITSL's published limits beside Protean's", () => {
    const { altRoute, photoLimitKb, sigLimitKb } = PORTAL_PRESETS.pan;
    expect([photoLimitKb, sigLimitKb]).toEqual([20, 10]);
    expect(altRoute?.photo).toEqual({ limitKb: 30, widthPx: 213, heightPx: 213, dpi: 300 });
    expect(altRoute?.signature).toEqual({ limitKb: 60, dpi: 600 });
  });

  it("offers the switch on PAN and nowhere else", () => {
    const pan = renderToStaticMarkup(<PortalResizer portalId="pan" compact />);
    expect(pan).toContain("Use UTIITSL sizes");
    expect(pan).toContain("scanSpecification.html");
    expect(renderToStaticMarkup(<PortalResizer portalId="rrb" compact />)).not.toContain("UTIITSL");
  });

  it("links a source for the form numbers", () => {
    const { context, contextSources } = PORTAL_PRESETS.pan;
    expect(context).toContain("Form 93 for an Indian citizen and Form 95 for a foreign citizen");
    expect(contextSources?.links.map((l) => new URL(l.url).hostname)).toEqual([
      "onlineservices.proteantech.in",
      "www.pan.utiitsl.com",
    ]);
    expect(fs.readFileSync("app/exam-requirements/[exam]/page.tsx", "utf8")).toContain("spec.contextSources.links.map");
  });

  it("lets the square be moved, so it can't cut off a head unseen", () => {
    const { widthPx, heightPx } = PORTAL_PRESETS.pan.altRoute!.photo;
    const portal = fs.readFileSync("components/tools/PortalResizer.tsx", "utf8");
    expect(portal).toContain("photoEdit={spec.photoEdit || !!route}");
    // Starts nearer the top than the middle, where heads are.
    const start = startingCrop({ width: 700, height: 900 }, widthPx / heightPx)!;
    expect(start).toEqual({ x: 0, y: 50, width: 700, height: 700 });
  });

  it("leaves nothing in UTIITSL mode that would switch back to Protean's limits", () => {
    const portal = fs.readFileSync("components/tools/PortalResizer.tsx", "utf8");
    expect(portal).toContain("hideNextSteps={!!route}");
    expect(portal).toContain("lockLimits={!!route}");
    // Named after the form, like the photo beside it.
    expect(portal).toContain("downloadName={`${portalId}-signature`}");
    expect(fs.readFileSync("components/tools/ResizeKbBody.tsx", "utf8")).toMatch(
      /result && !hideNextSteps && \(\s*<WorkflowNextSteps/,
    );
    const sig = fs.readFileSync("components/tools/SignatureWorkflowTool.tsx", "utf8");
    // Quick exam buttons, file type, Exam Kit step, preset menu.
    expect(sig.match(/\{!lockLimits && \(/g)).toHaveLength(4);
  });
});
