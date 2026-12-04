import { test, expect, type Page } from "@playwright/test";
import fs from "fs";

/**
 * The signature tab on exam pages (SignatureWorkflowTool) with a phone photo
 * of a signature: grey, shadowed paper. The tool used to treat anything darker
 * than luma 200 as ink, so the whole grey sheet survived: on RRB the JPG came
 * out 140 × 60 at 30 KB, but grey, with the signature shrunk to a quarter of
 * the width. RRB rejects "a non-white background" and a "blurred" signature.
 * Measured 4 Dec 2026: old code 49.7% grey pixels; fixed 2.1% grey with the
 * ink across 91% of the width, the same as a clean transparent PNG.
 */

type Fixture = { name: string; mimeType: string; buffer: Buffer };

/** Draws a signature in the page and returns it as a file. */
async function signatureFile(page: Page, kind: "grey-paper" | "transparent"): Promise<Fixture> {
  const b64 = await page.evaluate(async (k) => {
    const c = document.createElement("canvas");
    c.width = 1200;
    c.height = 800;
    const g = c.getContext("2d")!;
    if (k === "grey-paper") {
      // Phone-photo paper: grey, darker towards one side (a shadow).
      const grad = g.createLinearGradient(0, 0, 1200, 0);
      grad.addColorStop(0, "rgb(200,200,195)");
      grad.addColorStop(1, "rgb(150,150,145)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 1200, 800);
    }
    g.strokeStyle = "rgb(20,25,60)";
    g.lineWidth = 9;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(420, 430);
    g.bezierCurveTo(480, 330, 540, 500, 600, 390);
    g.bezierCurveTo(650, 310, 700, 480, 780, 400);
    g.stroke();
    const type = k === "grey-paper" ? "image/jpeg" : "image/png";
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), type, 0.95));
    let bin = "";
    for (const x of new Uint8Array(await blob.arrayBuffer())) bin += String.fromCharCode(x);
    return btoa(bin);
  }, kind);
  return kind === "grey-paper"
    ? { name: "IMG_signature.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") }
    : { name: "signature.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") };
}

/** Pixel classes of a downloaded JPG, plus the width share the ink spans. */
async function stats(page: Page, bytes: Buffer) {
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/jpeg;base64,${b64}`;
    await img.decode();
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, w, h).data;
    let grey = 0;
    let ink = 0;
    let minX = w;
    let maxX = -1;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (l <= 110) {
        ink += 1;
        const x = (i / 4) % w;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      } else if (l <= 245) grey += 1;
    }
    const n = w * h;
    return { w, h, grey: grey / n, ink: ink / n, inkSpan: maxX >= 0 ? (maxX - minX + 1) / w : 0 };
  }, bytes.toString("base64"));
}

async function rrbSignature(page: Page, kind: "grey-paper" | "transparent") {
  await page.goto("/exam-requirements/rrb/");
  await page.setInputFiles('input[type="file"]', await signatureFile(page, kind));
  const button = page.getByRole("button", { name: /download solid white jpg/i });
  await expect(button).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/^After · 140×60px$/)).toBeVisible({ timeout: 20_000 });
  const [dl] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const bytes = fs.readFileSync((await dl.path())!);
  return { bytes: bytes.length, ...(await stats(page, bytes)) };
}

test("RRB signature from grey phone-photo paper: white background, signature fills the frame", async ({ page }) => {
  const s = await rrbSignature(page, "grey-paper");
  // RRB CEN 06/2026: JPG/JPEG, 30–49 KB, 140 × 60 pixels.
  expect([s.w, s.h]).toEqual([140, 60]);
  expect(s.bytes).toBeGreaterThanOrEqual(30 * 1024);
  expect(s.bytes).toBeLessThanOrEqual(49 * 1000);
  expect(s.grey, `${(s.grey * 100).toFixed(1)}% grey pixels`).toBeLessThan(0.06);
  expect(s.inkSpan, `ink spans ${(s.inkSpan * 100).toFixed(0)}% of the width`).toBeGreaterThan(0.6);
  expect(s.ink).toBeGreaterThan(0.03);
});

test("RRB signature from a transparent PNG keeps its ink", async ({ page }) => {
  const s = await rrbSignature(page, "transparent");
  expect([s.w, s.h]).toEqual([140, 60]);
  expect(s.grey, `${(s.grey * 100).toFixed(1)}% grey pixels`).toBeLessThan(0.06);
  expect(s.inkSpan).toBeGreaterThan(0.6);
  expect(s.ink).toBeGreaterThan(0.03);
});
