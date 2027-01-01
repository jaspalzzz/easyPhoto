import { test, expect, type Page } from "@playwright/test";
import path from "path";
import fs from "fs";

const FACE_PHOTO = path.join(__dirname, "fixtures", "face-photo.jpg");

/**
 * Certifies the exam application kit — the most complex, highest-intent
 * workflow an applicant actually completes: pick exam -> photo -> signature ->
 * bundled ZIP. A break here fails the whole "get it right the first time"
 * promise. Asserts on the ACTUAL ZIP contents, not just that a download fired.
 */

async function makeScannedSignature(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 600;
    c.height = 300;
    const x = c.getContext("2d")!;
    x.fillStyle = "#ffffff";
    x.fillRect(0, 0, 600, 300);
    x.fillStyle = "#111111";
    x.beginPath();
    x.ellipse(300, 150, 120, 70, 0, 0, Math.PI * 2);
    x.fill();
    return c.toDataURL("image/png");
  });
  return Buffer.from(dataUrl.split(",")[1], "base64");
}

test("exam-package: SSC takes the photo live, so the signature alone finishes it", async ({ page }) => {
  await page.goto("/tools/exam-package/");
  // Scope to the exam CARDS (button.ep-card) — a bare /SSC/i button also matches the nav
  // mega-menu's "SSC Photo Tool" entry, which is not the wizard's selector.
  await page.locator("button.ep-card").filter({ hasText: "SSC" }).first().click();
  await expect(page.getByText(/you don't need a photo file/i)).toBeVisible();
  await page.setInputFiles('input[type="file"]', {
    name: "sig.png",
    mimeType: "image/png",
    buffer: await makeScannedSignature(page),
  });
  const finish = page.getByRole("button", { name: /^finish/i });
  await expect(finish).toBeEnabled({ timeout: 30_000 });
  await finish.click();

  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^download signature$/i }).click(),
  ]);
  expect(dl.suggestedFilename()).toBe("ssc-signature.jpg");
  // SSC publishes JPG/JPEG for the signature, 10 to 20 KB.
  const signature = fs.readFileSync((await dl.path())!);
  expect([signature[0], signature[1]]).toEqual([0xff, 0xd8]);
  expect(signature.length).toBeGreaterThanOrEqual(10 * 1024);
  expect(signature.length).toBeLessThanOrEqual(20 * 1000);
});

test("exam-package: IBPS exports the published fixed photo/signature frames and KB bands", async ({
  page,
}) => {
  await page.goto("/tools/exam-package/");
  await page.locator("button.ep-card").filter({ hasText: "IBPS" }).first().click();
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  const nextPhoto = page.getByRole("button", { name: /next: signature/i });
  await expect(nextPhoto).toBeEnabled({ timeout: 30_000 });
  await nextPhoto.click();
  await page.setInputFiles('input[type="file"]', {
    name: "sig.png",
    mimeType: "image/png",
    buffer: await makeScannedSignature(page),
  });
  const finish = page.getByRole("button", { name: /^finish/i });
  await expect(finish).toBeEnabled({ timeout: 30_000 });
  await finish.click();
  await expect(page.getByText(/Photo dimensions/i)).toBeVisible();
  await expect(page.getByText(/200×230px \(needs 200×230px\)/i)).toBeVisible();

  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /download all as zip/i }).click(),
  ]);
  const zipPath = await dl.path();
  expect(zipPath).not.toBeNull();
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(fs.readFileSync(zipPath!));
  expect(Object.keys(zip.files).sort()).toEqual(["ibps-README.txt", "ibps-photo.jpg", "ibps-signature.jpg"]);
  const photoBuf = await zip.file(/-photo\.jpg$/i)[0].async("nodebuffer");
  const signatureBuf = await zip.file(/-signature\.jpg$/i)[0].async("nodebuffer");

  const dimensions = async (bytes: Buffer) =>
    page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/jpeg;base64,${b64}`;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("output did not decode"));
      });
      return [img.naturalWidth, img.naturalHeight];
    }, bytes.toString("base64"));

  expect(await dimensions(photoBuf)).toEqual([200, 230]);
  expect(photoBuf.length).toBeGreaterThanOrEqual(20 * 1024);
  expect(photoBuf.length).toBeLessThanOrEqual(50 * 1000); // passes 1000- and 1024-byte KB portals
  expect(await dimensions(signatureBuf)).toEqual([140, 60]);
  expect(signatureBuf.length).toBeGreaterThanOrEqual(10 * 1024);
  expect(signatureBuf.length).toBeLessThanOrEqual(20 * 1000);
  expect(signatureBuf[0]).toBe(0xff);
  expect(signatureBuf[1]).toBe(0xd8);
});

test("exam-package: an aspect-only photo is cropped before it is marked ready", async ({
  page,
}) => {
  await page.goto("/tools/exam-package/");
  await page.locator("button.ep-card").filter({ hasText: "Voter ID" }).first().click();
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  const finish = page.getByRole("button", { name: /^finish/i });
  await expect(finish).toBeEnabled({ timeout: 30_000 });
  await finish.click();

  await expect(page.getByText(/Photo aspect ratio/i)).toBeVisible();
  await expect(page.getByText(/width ÷ height 0\.778/i)).toBeVisible();

  // One file needs no ZIP.
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /^download photo$/i }).click(),
  ]);
  const photoBuf = fs.readFileSync((await dl.path())!);
  const [width, height] = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/jpeg;base64,${b64}`;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("output did not decode"));
    });
    return [img.naturalWidth, img.naturalHeight];
  }, photoBuf.toString("base64"));
  expect(width / height).toBeCloseTo(35 / 45, 2);
});
