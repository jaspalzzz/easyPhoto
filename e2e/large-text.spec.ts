import { test, expect, type Page } from "@playwright/test";

/** With the phone's text at twice its size, words must stay inside their boxes. */
async function choosePhoto(page: Page, path: string) {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(path);
  await page.addStyleTag({ content: "html { font-size: 200% !important }" });
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 600;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(200, 300);
    g.bezierCurveTo(330, 160, 480, 440, 700, 280);
    g.stroke();
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  await page.locator('main input[type="file"]').first().setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") });
}

test("name and date: the size row and Download grow with the text", async ({ page }) => {
  await choosePhoto(page, "/tools/photo-with-name-date/");
  const download = page.getByRole("button", { name: /download & export/i });
  await expect(download).toBeVisible();
  const row = page.locator("div", { has: page.locator(":scope > #name-date-preset") });
  for (const part of [row, download]) {
    expect(await part.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  }
});

test("signature: size and measurements don't run into each other", async ({ page }) => {
  await choosePhoto(page, "/tools/signature-resize/");
  const size = (await page.locator("span", { hasText: /^File size:/ }).boundingBox())!;
  const measurements = (await page.locator("span", { hasText: /^Dimensions:/ }).boundingBox())!;
  const apart = measurements.y >= size.y + size.height - 1 || measurements.x >= size.x + size.width;
  expect(apart).toBe(true);
});
