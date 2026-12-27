import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const privacy = fs.readFileSync(path.join(root, "app/privacy/page.tsx"), "utf8");
const headers = fs.readFileSync(path.join(root, "public/_headers"), "utf8");
const runtimeSources = [
  fs.readFileSync(path.join(root, "lib/faceDetection.ts"), "utf8"),
  fs.readFileSync(path.join(root, "lib/ocr.ts"), "utf8"),
  fs.readFileSync(path.join(root, "lib/segmentation.ts"), "utf8"),
].join("\n");

const disclosedHosts = [
  "cdn.jsdelivr.net",
  "models.easyphoto.in",
  "huggingface.co",
] as const;

describe("privacy network-host disclosure", () => {
  it("names every model/runtime host used by the browser and permitted by CSP", () => {
    for (const host of disclosedHosts) {
      expect(runtimeSources, host + " is used by runtime code").toContain(host);
      expect(headers, host + " is permitted by CSP").toContain(host);
    }

    expect(privacy).toContain("jsDelivr");
    expect(privacy).toContain("models.easyphoto.in");
    expect(privacy).toContain("Hugging Face");
  });

  // Since 21 Nov 2026 the face-detection engine and model are files of this
  // site (lib/faceModelAssets.ts), so the policy says so and no longer names
  // Google Cloud Storage, which nothing downloads from any more.
  it("says face detection comes from easyphoto.in and names no host it no longer uses", () => {
    const faceSources = ["lib/faceDetection.ts", "lib/faceModelAssets.ts"]
      .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
      .join("\n");
    expect(faceSources).not.toMatch(/https?:\/\//);
    expect(runtimeSources).not.toContain("storage.googleapis.com");
    expect(privacy).toMatch(/face-detection\s+software\s+comes\s+from\s+easyphoto\.in\s+itself/);
    expect(privacy).not.toContain("Google Cloud Storage");
  });

  // Background removal downloads two things. The model comes from
  // models.easyphoto.in (lib/segmentation.ts). The engine that runs it,
  // onnxruntime-web, is fetched from cdn.jsdelivr.net by the
  // @huggingface/transformers library's own default, so no URL for it appears
  // in our source; it was seen on the live site on 23 Nov 2026. Until then the
  // policy named jsDelivr for text reading only.
  it("says background removal's software comes from jsDelivr and its data file from our own server", () => {
    const text = privacy.replace(/\s+/g, " ");
    expect(text).toMatch(/Background removal needs two downloads: the software that runs it comes from jsDelivr/);
    expect(text).toMatch(/its data file comes from models\.easyphoto\.in/);
    expect(text).toMatch(/the same data file is fetched from Hugging Face/);
  });

  it("does not disclose the obsolete staticimgly host", () => {
    expect(headers).not.toContain("staticimgly.com");
    expect(privacy).not.toContain("staticimgly.com");
  });

  // Owner decision, 14 Oct 2026 (option B): ads may run on photo tools, below
  // the result; ID-document and PDF pages never load the ad scripts
  // (lib/adExclusions.ts, test/adExclusions.test.ts). Owner decision, 2 Dec
  // 2026: ads above the tool too, plus the Auto ads anchor bar and side rails.
  // Ads went live on 2 Dec 2026, and Google's Auto ads side rails were turned
  // off on 3 Dec (our own units fill the margins, components/site/SideAdFrame),
  // so the policy speaks in the present tense and promises no Google rails.
  it("discloses AdSense cookies, where ads run, and the ad-free document pages", () => {
    expect(privacy).toContain("easyPhoto shows Google AdSense ads");
    expect(privacy).not.toMatch(/does\s+not\s+show\s+ads\s+yet/);
    expect(privacy).not.toMatch(/ads\s+are\s+switched\s+on/);
    expect(privacy).not.toMatch(/empty\s+side\s+margins/);
    expect(privacy).not.toMatch(/handles\s+your\s+data:\s+it\s+doesn't/);
    expect(privacy).toContain("Google AdSense");
    expect(privacy).toContain("use cookies or similar technologies");
    expect(privacy).toMatch(/never\s+inside\s+the\s+upload,\s+preview\s+or\s+download\s+area/);
    expect(privacy).toMatch(/above\s+and\s+below\s+the\s+tool/);
    expect(privacy).toMatch(/bar\s+at\s+the\s+bottom\s+of\s+the\s+screen\s+on\s+phones/);
    expect(privacy).toMatch(/an\s+ad\s+in\s+each\s+side\s+margin/);
    expect(privacy).toMatch(/Pages\s+for\s+ID\s+photos/);
    // Text reading, scan-to-PDF and every PDF tool are retired (public/_redirects).
    expect(privacy).not.toMatch(/text-reading|scan\s+into\s+a\s+PDF|ID\s+documents\s+and\s+PDFs/);
    expect(privacy).toMatch(/never\s+load\s+Google&apos;s\s+advertising\s+or\s+consent\s+scripts/);
  });

  it("documents the regional consent flow and keeps its required hosts constrained", () => {
    expect(privacy).toContain("European Economic Area");
    expect(privacy).toContain("United Kingdom");
    expect(privacy).toContain("Switzerland");
    expect(privacy).toContain("Privacy and cookie settings");

    const csp = headers.match(/Content-Security-Policy: ([^\n]+)/)?.[1] || "";
    for (const directive of ["script-src", "frame-src", "connect-src"]) {
      const value = csp.match(new RegExp(`${directive} ([^;]+)`))?.[1] || "";
      expect(value).toContain("https://fundingchoicesmessages.google.com");
      expect(value).not.toContain("*.google.com");
    }
    const imageSources = csp.match(/img-src ([^;]+)/)?.[1] || "";
    expect(imageSources).toContain("https://ep1.adtrafficquality.google");
    expect(imageSources).not.toContain("*.adtrafficquality.google");
    expect(headers).toContain("Referrer-Policy: strict-origin-when-cross-origin");
    expect(headers).not.toContain("Referrer-Policy: no-referrer");
  });
});

// Since ads went live (2 Dec 2026), pages with ads run Google's advertising
// cookies, so site-wide trust badges may only make claims about the user's
// files. "100% Private" and "No Data Stored" overclaimed (MakeAdsenseTool
// review, 7 Dec 2026).
describe("site-wide privacy claims match the ads-on policy", () => {
  const badgeSources = [
    "components/site/Footer.tsx",
    "components/site/MainNav.tsx",
    "components/site/TrustStrip.tsx",
    "components/site/ExploreTools.tsx",
    "components/tools/ToolPage.tsx",
    "components/site/DocPhotoLanding.tsx",
    "lib/complianceCard.ts",
  ].map((file) => fs.readFileSync(path.join(root, file), "utf8"));

  it("makes no blanket privacy or no-data claim in the header, footer or trust pills", () => {
    for (const source of badgeSources) {
      expect(source).not.toMatch(/label:\s*"100% Private"/);
      expect(source).not.toMatch(/label:\s*"No Data Stored"/);
      expect(source).not.toMatch(/nothing\s+leaves\s+your\s+(browser|device)/i);
      expect(source).not.toMatch(/100% private/i);
      expect(source).not.toMatch(/nothing\s+is\s+uploaded\s+or\s+stored/i);
    }
  });

  it("describes only the tools the site still offers in its Organization schema", () => {
    const schema = fs.readFileSync(path.join(root, "lib/schema.ts"), "utf8");
    expect(schema).not.toContain("image and PDF utilities");
    expect(schema).not.toContain("PDF compression, merging and conversion");
    expect(schema).not.toContain("privacy-first");
    expect(schema).not.toContain("Private tools");
  });
});

/** Ads have run since 2 Dec 2026, so no page may still call them a plan. */
describe("ads are described as running", () => {
  const files = ["app/about/page.tsx", "app/tools/page.tsx", "components/site/Faq.tsx", "components/site/TrustStrip.tsx"];
  it.each(files)("%s says ads help pay for the site", (file) => {
    const text = fs.readFileSync(path.join(root, file), "utf8").replace(/\s+/g, " ");
    expect(text).toMatch(/optional tips and ads help pay for/i);
    expect(text).not.toMatch(/will also carry ads/);
  });
});
