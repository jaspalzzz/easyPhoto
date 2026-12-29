import { test, expect, type Page } from "@playwright/test";
import fs from "fs";

/**
 * /tools/sign-image/ keeps the kind of file it was given: a PNG upload is
 * saved as a PNG ("sign on image png"), a JPG photo as a JPG.
 */

async function imageFile(page: Page, type: "image/png" | "image/jpeg"): Promise<Buffer> {
  const dataUrl = await page.evaluate((t) => {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 600;
    const g = c.getContext("2d")!;
    g.fillStyle = "#dddddd";
    g.fillRect(0, 0, c.width, c.height);
    return c.toDataURL(t);
  }, type);
  return Buffer.from(dataUrl.split(",")[1], "base64");
}

async function drawSignature(page: Page) {
  await page.getByRole("button", { name: /draw signature/i }).click();
  const pad = (await page.locator("main canvas").boundingBox())!;
  await page.mouse.move(pad.x + 40, pad.y + pad.height / 2);
  await page.mouse.down();
  await page.mouse.move(pad.x + 90, pad.y + 40, { steps: 8 });
  await page.mouse.move(pad.x + 160, pad.y + pad.height - 40, { steps: 8 });
  await page.mouse.up();
  await page.getByRole("button", { name: /use drawn signature/i }).click();
  await expect(page.locator("#image-signer-save-btn")).toBeEnabled();
}

async function save(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#image-signer-save-btn").click(),
  ]);
  return { name: download.suggestedFilename(), bytes: fs.readFileSync((await download.path())!) };
}

test("sign-image: a PNG is saved as a PNG", async ({ page }) => {
  await page.goto("/tools/sign-image/");
  await page.setInputFiles("#image-signer-file-input", {
    name: "document.png",
    mimeType: "image/png",
    buffer: await imageFile(page, "image/png"),
  });
  await expect(page.getByAltText("Document Base")).toBeVisible();
  await drawSignature(page);
  const png = await save(page);
  expect(png.name).toBe("document-signed.png");
  expect(png.bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
});

test("sign-image: a JPG photo is still saved as a JPG", async ({ page }) => {
  await page.goto("/tools/sign-image/");
  await page.setInputFiles("#image-signer-file-input", {
    name: "photo.jpg",
    mimeType: "image/jpeg",
    buffer: await imageFile(page, "image/jpeg"),
  });
  await expect(page.getByAltText("Document Base")).toBeVisible();
  await drawSignature(page);
  const jpg = await save(page);
  expect(jpg.name).toBe("photo-signed.jpg");
  expect(jpg.bytes.subarray(0, 2).toString("hex")).toBe("ffd8");
});
