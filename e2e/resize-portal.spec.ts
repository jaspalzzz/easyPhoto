import { test, expect, type Page } from "@playwright/test";
import path from "path";
import fs from "fs";

const FACE_PHOTO = path.join(__dirname, "fixtures", "face-photo.jpg");

/**
 * Certifies the resize-KB engine and the voter-ID portal workflow — the other
 * emerging click cluster in GSC ("voter id photo size in mb", "voter id photo
 * resize"). The voter-ID resizer is ResizeKbTool wired to the ECI spec, so a
 * bug in either the spec surfacing or the compressor breaks a click earner.
 */

async function decode(page: Page, bytes: Buffer): Promise<[number, number]> {
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/jpeg;base64,${b64}`;
    await new Promise((res, rej) => {
      img.onload = () => res(undefined);
      img.onerror = rej;
    });
    return [img.naturalWidth, img.naturalHeight] as [number, number];
  }, bytes.toString("base64"));
}

/** Sets the KB target, compresses, waits for the receipt, downloads. Returns
 * the downloaded bytes. `formLimit`: a form page's receipt names the form's own
 * limit, not the smaller size the visitor typed. */
async function compressAndDownload(page: Page, target: number, formLimit = target): Promise<Buffer> {
  await page.getByLabel("Target size in KB").first().fill(String(target));
  await page.getByRole("button", { name: /compress to size/i }).click();
  // Form pages show a receipt; /tools/resize-kb/ says it in one line.
  await expect(page.getByText(new RegExp(`needs ≤ ${formLimit} KB|^Done: .* under ${target} KB$`))).toBeVisible({
    timeout: 30_000,
  });
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /download jpg/i }).click(),
  ]);
  const p = await dl.path();
  expect(p, "download did not save").not.toBeNull();
  return fs.readFileSync(p!);
}

test("resize-kb: the downloaded file genuinely stays under the target and decodes", async ({
  page,
}) => {
  await page.goto("/tools/resize-kb/");
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);

  const bytes = await compressAndDownload(page, 25);
  // The promise the tool makes to an applicant: the FILE, not just the label.
  // Portals count 1 KB as 1000 or 1024 bytes: the cap must hold in the smaller
  // unit (× 1000) and the floor in the larger one (× 1024).
  expect(bytes.length, `downloaded ${bytes.length} B`).toBeLessThanOrEqual(25 * 1000);

  const [w, h] = await decode(page, bytes);
  expect(w, "output must be a valid, non-empty image").toBeGreaterThan(0);
  expect(h).toBeGreaterThan(0);
});

test("resize-kb: a very tight 10 KB target still yields a valid, non-corrupt image", async ({
  page,
}) => {
  await page.goto("/tools/resize-kb/");
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);

  const bytes = await compressAndDownload(page, 10);
  expect(bytes.length, `downloaded ${bytes.length} B`).toBeLessThanOrEqual(10 * 1000);
  // Must still decode to a real image — a tiny target must not corrupt output.
  const [w, h] = await decode(page, bytes);
  expect(w, "10 KB output still decodes").toBeGreaterThan(20);
  expect(h).toBeGreaterThan(20);
});

test("resize-kb: the ?target=50 preset stays under 50 KB counted as 1000 bytes", async ({
  page,
}) => {
  // Production shipped 50,928 B here: under 50 × 1024, rejected by portals
  // that count 1 KB as 1000 bytes.
  await page.goto("/tools/resize-kb/?target=50");
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  await expect(page.getByLabel("Target size in KB").first()).toHaveValue("50");
  await page.getByRole("button", { name: /compress to size/i }).click();
  await expect(page.getByText(/^Done: .* under 50 KB$/)).toBeVisible({ timeout: 30_000 });
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /download jpg/i }).click(),
  ]);
  const bytes = fs.readFileSync((await dl.path())!);
  expect(bytes.length, `downloaded ${bytes.length} B`).toBeLessThanOrEqual(50 * 1000);
  const [w, h] = await decode(page, bytes);
  expect(w).toBeGreaterThan(0);
  expect(h).toBeGreaterThan(0);
});

test("voter-id-photo-resizer: surfaces the ECI spec and binds output to a set target", async ({
  page,
}) => {
  await page.goto("/voter-id-photo-resizer/");

  // The literal answer a "voter id photo size in mb" searcher is looking for
  // must be on the page (ECI Form 6 cap 2 MB, kept at 2000 KB so either byte count accepts it).
  await expect(page.getByText(/2000 KB/i).first()).toBeVisible();

  // The embedded resizer (defaultKb 2000) must still compress to a tight target
  // — the spec description itself recommends ~100-300 KB for fast upload.
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  const bytes = await compressAndDownload(page, 100, 2000);
  expect(bytes.length, `downloaded ${bytes.length} B`).toBeLessThanOrEqual(100 * 1000);
  const [w, h] = await decode(page, bytes);
  expect(
    w / h,
    `Voter ID output ${w}×${h} must retain the stored 35:45 portrait ratio`
  ).toBeCloseTo(35 / 45, 2);
});

// /tnpsc-photo-resizer/ is a retired route (host redirect); the resizer lives on the exam page.
test("tnpsc exam page: exports the published 130x170 frame instead of treating it as a minimum", async ({
  page,
}) => {
  await page.goto("/exam-requirements/tnpsc/");
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  const kb = page.getByLabel("Target size in KB").first();
  await kb.fill("10");
  // Below the 20 KB floor clamps on blur, not on every keystroke — to 21, the
  // lowest cap that still holds a 20 × 1024-byte floor in 1000-byte KB.
  await kb.blur();
  await expect(kb).toHaveValue("21");
  await page.getByRole("button", { name: /compress to size/i }).click();
  await expect(page.getByText(/needs 130×170/i)).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /download jpg/i }).click(),
  ]);
  const filePath = await download.path();
  expect(filePath).not.toBeNull();
  const bytes = fs.readFileSync(filePath!);
  expect(await decode(page, bytes)).toEqual([130, 170]);
  expect(bytes.length).toBeGreaterThanOrEqual(20 * 1024);
  expect(bytes.length).toBeLessThanOrEqual(21 * 1000);
});

test("portal resizer: photo and signature tabs restore only their own source", async ({
  page,
}) => {
  await page.goto("/exam-requirements/ibps/");
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  await expect(page.getByText(/face-photo\.jpg/i)).toBeVisible();

  await page.getByRole("button", { name: /clean & compress signature/i }).click();
  await expect(page.getByText(/face-photo\.jpg/i)).toHaveCount(0);
  await expect(page.getByText(/drop your signature, or click to browse/i)).toBeVisible();

  await page.getByRole("button", { name: /compress portal photo/i }).click();
  await expect(page.getByText(/face-photo\.jpg/i)).toBeVisible({ timeout: 15_000 });
});

test("portal resizer: prepared photo carries into the selected Exam Kit", async ({
  page,
}) => {
  await page.goto("/exam-requirements/ibps/");
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  await page.getByRole("button", { name: /compress to size/i }).click();
  const next = page.getByRole("button", { name: /add your signature in the exam kit/i });
  await expect(next).toBeVisible({ timeout: 30_000 });
  await next.click();

  await expect(page).toHaveURL(/\/tools\/exam-package\/$/);
  await expect(page.getByText(/^IBPS Exams$/i)).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/upload a scan\/photo of your signature/i)).toBeVisible({
    timeout: 30_000,
  });
});

// OCI's FAQ: square photo, "The maximum dimensions are 900 pixels (width) x 900
// pixels (height)" (minimum 200). A 1024 × 1024 photo used to come out at full
// size, which the OCI portal rejects.
test("oci exam page: the photo comes out square and within 200–900 px", async ({ page }) => {
  await page.goto("/exam-requirements/oci/");
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  await page.getByRole("button", { name: /compress to size/i }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /download jpg/i }).click({ timeout: 30_000 }),
  ]);
  const bytes = fs.readFileSync((await download.path())!);
  const [w, h] = await decode(page, bytes);
  expect(w, `${w}×${h}`).toBe(h);
  expect(w, `${w}×${h}`).toBeGreaterThanOrEqual(200);
  expect(w, `${w}×${h}`).toBeLessThanOrEqual(900);
});

// UPSC: "Face must cover at least 75% or 3/4th of the area in the photo". The
// fixture is a wide shot with a small head, so the tool measures it, offers a
// closer crop on request (never automatically) and exports that crop.
test("upsc exam page: measures face coverage and exports the closer crop", async ({ page }) => {
  await page.goto("/exam-requirements/upsc/");
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  await expect(page.getByText(/your face fills about \d+% of the photo\. UPSC asks for 75% or more/i)).toBeVisible({
    timeout: 30_000,
  });

  await page.getByRole("button", { name: /^crop closer$/i }).click();
  const after = page.getByText(/cropped closer: your face now fills about (\d+)%/i);
  await expect(after).toBeVisible();
  const coverage = Number((await after.innerText()).match(/about (\d+)%/)![1]);
  expect(coverage).toBeGreaterThanOrEqual(75);
  await expect(page.getByRole("button", { name: /^undo crop$/i })).toBeVisible();

  await page.getByRole("button", { name: /compress to size/i }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /download jpg/i }).click({ timeout: 30_000 }),
  ]);
  const bytes = fs.readFileSync((await download.path())!);
  const [w, h] = await decode(page, bytes);
  // The 1024 × 1024 photo comes out as the portrait crop, not the whole shot.
  expect(w, `${w}×${h}`).toBeLessThan(1024);
  expect(h, `${w}×${h}`).toBeGreaterThan(w);
  expect(bytes.length).toBeGreaterThanOrEqual(20 * 1024);
  expect(bytes.length).toBeLessThanOrEqual(200 * 1000);
});

test("upsc exam page: undo crop restores the whole photo", async ({ page }) => {
  await page.goto("/exam-requirements/upsc/");
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  await page.getByRole("button", { name: /^crop closer$/i }).click({ timeout: 30_000 });
  await expect(page.getByAltText("Original, cropped closer")).toBeVisible();
  await page.getByRole("button", { name: /^undo crop$/i }).click();
  await expect(page.getByAltText("Original", { exact: true })).toBeVisible();
  await expect(page.getByText(/^your face fills about \d+%/i)).toBeVisible();
});

test("upsc exam page: a photo the face already fills passes without a crop", async ({ page }) => {
  // The tool's own closer crop of the wide shot is a photo the face fills.
  await page.goto("/exam-requirements/upsc/");
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  await page.getByRole("button", { name: /^crop closer$/i }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: /compress to size/i }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /download jpg/i }).click({ timeout: 30_000 }),
  ]);
  const tight = fs.readFileSync((await download.path())!);

  await page.goto("/exam-requirements/upsc/");
  await page.setInputFiles('input[type="file"]', { name: "tight.jpg", mimeType: "image/jpeg", buffer: tight });
  const measured = page.getByText(/your face fills about (\d+)% of the photo/i);
  await expect(measured).toBeVisible({ timeout: 30_000 });
  expect(Number((await measured.innerText()).match(/about (\d+)%/)![1])).toBeGreaterThanOrEqual(75);
  await expect(page.getByRole("button", { name: /^crop closer$/i })).toHaveCount(0);
  await expect(page.getByText(/cut off|can.t be cropped closer/i)).toHaveCount(0);
});

test("upsc exam page: a photo with no face says so", async ({ page }) => {
  await page.goto("/exam-requirements/upsc/");
  const blank = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 600;
    c.height = 800;
    const g = c.getContext("2d")!;
    g.fillStyle = "#d8d4cc";
    g.fillRect(0, 0, c.width, c.height);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.9));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  });
  await page.setInputFiles('input[type="file"]', {
    name: "blank.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(blank, "base64"),
  });
  await expect(page.getByText(/couldn.t find a face/i)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /compress to size/i })).toBeEnabled();
});

test("ibps exam page has no face-coverage check (only UPSC publishes one)", async ({ page }) => {
  await page.goto("/exam-requirements/ibps/");
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  await expect(page.getByRole("button", { name: /compress to size/i })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/your face fills about/i)).toHaveCount(0);
  await expect(page.getByText(/checking how much of the photo/i)).toHaveCount(0);
});

// UPSC's instructions (§1a, §2e): save the photo as "photo" and the signature
// as "signature" (JPG). The download now carries that name.
test("upsc exam page: the photo downloads as photo.jpg", async ({ page }) => {
  await page.goto("/exam-requirements/upsc/");
  await page.setInputFiles('input[type="file"]', FACE_PHOTO);
  await page.getByRole("button", { name: /compress to size/i }).click({ timeout: 30_000 });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /download jpg/i }).click({ timeout: 30_000 }),
  ]);
  expect(download.suggestedFilename()).toBe("photo.jpg");
});
