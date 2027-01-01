import fs from "fs";
import path from "path";
import { expect, test, webkit, type Page } from "@playwright/test";

/**
 * Safari's canvas has no `filter`, and the sliders that used it changed nothing
 * there: no brighter photo, no smoother ink, and no word about it (30 Dec 2026).
 * Runs in the "webkit" project; needs `npx playwright install webkit` once.
 */
test.skip(!fs.existsSync(webkit.executablePath()), "WebKit is not installed");
test.setTimeout(120_000);

const FACE = path.join(__dirname, "fixtures", "face-photo.jpg");

const download = async (page: Page, button: RegExp) => {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).first().click()]);
  const bytes = fs.readFileSync(await file.path());
  if (await page.locator("dialog[open]").count()) await page.keyboard.press("Escape");
  return bytes;
};

/** Average lightness of the picture, 0 (black) to 255 (white). */
const lightness = (page: Page, bytes: Buffer) =>
  page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/*;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = Math.round((400 * img.naturalHeight) / img.naturalWidth);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
    return sum / (data.length / 4);
  }, bytes.toString("base64"));

test("brightness reaches the print sheet's file", async ({ page }) => {
  await page.goto("/tools/print-sheet/");
  expect(await page.evaluate(() => "filter" in CanvasRenderingContext2D.prototype), "Safari learnt canvas filters: this test proves nothing now").toBe(false);
  await page.locator('main input[type="file"]').first().setInputFiles(FACE);
  const before = await lightness(page, await download(page, /Download JPG/));
  await page.getByLabel("Brightness").fill("120");
  await page.waitForTimeout(600);
  const after = await lightness(page, await download(page, /Download JPG/));
  // Most of the sheet is white paper, so the photos' own change counts for little.
  expect(after - before).toBeGreaterThan(1);
});

test("ink smoothing smooths the ink", async ({ page }) => {
  await page.goto("/tools/signature-resize/");
  // A comb of thin strokes: smoothed, it runs together into one block.
  const comb = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 400;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 900, 400);
    ctx.fillStyle = "#111";
    for (let x = 200; x < 700; x += 6) ctx.fillRect(x, 120, 3, 160);
    ctx.fillRect(200, 195, 500, 10);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.locator('main input[type="file"]').first().setInputFiles({ name: "sign.png", mimeType: "image/png", buffer: Buffer.from(comb, "base64") });
  const before = await lightness(page, await download(page, /^Download/));
  await page.getByRole("button", { name: /clean/i }).first().click();
  await page.locator("#sig-ink-smoothing").fill("3");
  await page.waitForTimeout(1500);
  const after = await lightness(page, await download(page, /^Download/));
  expect(before - after).toBeGreaterThan(20);
});
