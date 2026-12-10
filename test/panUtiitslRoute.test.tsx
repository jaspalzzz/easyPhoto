import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PortalResizer } from "@/components/tools/PortalResizer";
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
});
