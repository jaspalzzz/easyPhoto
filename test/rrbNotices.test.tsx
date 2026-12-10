import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PORTAL_PRESETS } from "@/lib/portalPresets";
import { ExamNoticesTable } from "@/components/site/ExamNoticesTable";

// RRB published a separate notice per post in 2026, read on rrb.indianrailways.gov.in
// (10 Dec 2026). They share the signature file rules; Station Master's scan
// box is 50 × 20 mm (CEN 08/2026 §16.6), the others 35 × 20 mm.
const rrb = PORTAL_PRESETS.rrb;

describe("RRB notices", () => {
  it("lists each 2026 notice with its own official listing", () => {
    expect(rrb.notices?.map((n) => n.number)).toEqual([
      "CEN 06/2026",
      "CEN 07/2026",
      "CEN 08/2026",
      "CEN 09/2026",
    ]);
    for (const n of rrb.notices ?? []) {
      const cen = n.number.replace("CEN ", "");
      expect(n.url).toBe(
        `https://rrb.indianrailways.gov.in/getdata?cennum=${cen}&loc=chennai&category=Notification`,
      );
      expect(n.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(n.published).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("gives Station Master its own 50 × 20 mm box", () => {
    const boxes = Object.fromEntries((rrb.notices ?? []).map((n) => [n.post, n.signatureBox]));
    expect(boxes).toEqual({
      "NTPC Graduate": "35 × 20 mm",
      "NTPC Under Graduate": "35 × 20 mm",
      "Station Master": "50 × 20 mm",
      "Isolated Categories": "35 × 20 mm",
    });
  });

  it("no longer says one notice covers every post", () => {
    expect(rrb.context).not.toMatch(/These rules are from CEN 06\/2026/);
    expect(rrb.applicationNotes?.join(" ")).not.toMatch(/centred in a 35 × 20 mm box/);
  });

  it("renders one row per post, linking each notice", () => {
    const html = renderToStaticMarkup(<ExamNoticesTable authority="RRB" notices={rrb.notices ?? []} />);
    expect(html.match(/<tr /g) ?? []).toHaveLength(5); // header + 4 posts
    const row = html.slice(html.indexOf(">Station Master</th>"), html.indexOf("</tr>", html.indexOf(">Station Master</th>")));
    expect(row).toContain('href="https://rrb.indianrailways.gov.in/getdata?cennum=08/2026&amp;loc=chennai&amp;category=Notification"');
    expect(row).toContain(">CEN 08/2026</a>");
    expect(row).toContain(">50 × 20 mm</td>");
    expect(html).toContain('rel="noopener noreferrer"');
  });
});
