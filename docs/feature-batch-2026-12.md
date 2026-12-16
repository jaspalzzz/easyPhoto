# F1 plan: bulk, do one job to many images at once (7 Dec 2026)

The owner, 7 Dec 2026: "I have 100 images, need to convert to KB or reduce, I
can do it one shot. I have 100 images that need to remove the background (like
online product sellers do). I have 100 images, convert JPEG/JPG → PNG. This is
called batch or bulk. Also include this."

So bulk is not tied to one form. Drop many images, pick the job, and get them
all back. This plan follows CLAUDE.md §7.

**Owner decision logged.** This widens the 2 Nov 2026 site identity (photo and signature prep for Indian online applications, no generic tools) to include bulk jobs for anyone, such as online product sellers. It adds no new URL: §1 stays.

## 1. The three bulk jobs

| Job | Who | Example |
|---|---|---|
| **Reduce / resize** | Cyber cafés, CSC operators, applicants | 100 photos → each under 50 KB, or each 200 × 230 px, or each 4.5 × 3.5 cm at 200 DPI |
| **Remove background** | Online product sellers, applicants | 100 product photos → transparent PNG, or on pure white, square, product centred |
| **Convert format** | Everyone | 100 JPG/JPEG/HEIC/WebP → PNG (or JPG, WebP, one PDF) |

The jobs combine. "Remove background → white → square 1000 × 1000 → JPG under 200 KB" is one run.

## 2. One bulk engine, opened from three existing pages

One shared component, `BulkProcessor`, runs the steps in this order for each file. Each page opens it with its own job switched on first:

| Step | Options |
|---|---|
| 1. **Background** | Keep · remove → transparent · white · a colour |
| 2. **Frame** | Keep · exact pixels (W × H) · cm or mm at a DPI · square. If the shape differs: crop to fill (centred), or fit with padding (no cropping; product photos default to fit, with a padding %) |
| 3. **Format** | JPG · PNG · WebP · **one PDF** of all files |
| 4. **File size** | No limit · max KB, plus an optional min KB (the band) |
| 5. **DPI** | Written into the file: 72 / 100 / 150 / 200 / 300 / custom |
| 6. **Names** | Keep the original names · number them (`photo-001.png`) · add a word before or after |

**Presets** fill the steps in one tap:
- **Exam presets** ("RRB · Signature", "SSC · Photo", "AFCAT · Thumb") read `lib/portalPresets.ts`, with official sources (§3).
- **Generic presets** carry no claims about anyone's rules: "Transparent PNG", "White background, square", "Under 100 KB JPG", "All to PNG".
- We do **not** claim marketplace rules (Amazon, Flipkart, Meesho), because we haven't checked their official pages. If we add such presets later, they need the official source and date, like exam presets.

**Where each job opens.** All are existing indexed URLs (§1).

| Page | Job switched on first | Ads |
|---|---|---|
| `/tools/resize-kb/` | File size, frame, DPI | Yes |
| `/convert/` | Format | Yes |
| `/tools/background-removal/` | Background | **No.** The background model needs cross-origin isolation (COEP), and ad frames can't load under it (`lib/adExclusions.ts`). |

The background step runs **only on `/tools/background-removal/`**. On the other two pages, choosing "remove background" sends the visitor there with the same settings.

Bulk background removal therefore earns no ad money directly. It brings a new audience (sellers), repeat visits and links. The ad pages carry the reduce and convert jobs.

**Output.**
- Each file gets a row: thumbnail, final size, pixels and KB, and pass or fail against what was asked. If a file can't meet a limit, the row says why (§4: never degrade silently).
- **Download all as one ZIP**, or each file on its own.
- **Free, private, no cap on files.** imageresizer.com allows 5 free, then charges, and uploads every file.

## 3. Not in v1

- **Name and date on photos:** different for every person.
- **Signature cleaning:** each signature needs its own ink check.

Both stay in their single-file tools.

## 4. SEO-visible impact (§2)

**None.** The SEO diff (§6.3) must show 0 pages changed.
- The bulk view and its labels exist only in the browser, after a drop of two or more files. The static HTML changes only by the file input gaining `multiple`.
- Telling visitors about bulk in the page text (a line under the tool, an FAQ) is SEO-visible. That waits for the December core update to end, plus 14 days, and the owner's read-aloud pass. It goes with S1.

### How visitors find bulk (owner decision, 7 Dec 2026)

- **Now (not seen by Google):** after one photo is uploaded, an "Add more photos" button sits next to "New image". It keeps that photo, adds the new ones and opens the bulk view. Picking or dropping several photos at once also opens it.
- **Waits for the quiet window** (owner, 7 Dec 2026: "Wait for the window"): everything below is SEO-visible, so it ships as one release once the December 2026 core update has ended plus 14 days, after the owner's read-aloud pass.
  - The upload box on `/tools/resize-kb/`: "Drop photos, or click to browse: one, or many at once."
  - A short section on the same page, "Resize many photos at once", with three steps and one FAQ ("Can I resize multiple photos to 20 KB at once?").
  - The page title stays for the S1 KB snippet experiment (one variable at a time).
- **Demand evidence** (Google autocomplete, India, 7 Dec 2026): "bulk image resizer in kb", "bulk photo resizer in 20 kb", "resize multiple image to 20kb / 50kb / 100kb", "bulk image compressor to 100kb", "convert multiple jpg to one pdf", "all exam photo resizer". GSC shows none for us yet, because no page mentions bulk.

## 5. Performance (§6.6) and low-end devices

- **First-load JS: +0 KB.** The bulk view, JSZip, pdf-lib and the background model load only after a multi-file drop. All are already in the project, so there is no new dependency (§6.7).
- **One file at a time.** Each image is decoded, processed, encoded and released before the next. The existing pieces are reused: compressor (`lib/compress.ts`), DPI writer (`lib/jpegDensity.ts`), HEIC decoder (`lib/heic.ts`), background model (`lib/segmentation.ts`, WebGPU when available), PDF builder (`lib/imagesToPdf.ts`).
- **Background removal is the slow job.** It takes about 1–3 s an image with WebGPU on a laptop, and much longer on a cheap phone. The view shows the time remaining. For more than 20 files on a phone, it suggests a computer.
- **Targets**, measured on the local export:
  - 100 phone photos (12 MP) → under 50 KB JPG in under 90 s on a laptop, and no crash on a 4 GB Android profile at 4× CPU throttle;
  - 100 JPG → PNG in under 60 s on a laptop;
  - 20 product photos → white, square: time recorded on WebGPU and on CPU;
  - cancel works mid-run, and finished files stay downloadable.

## 6. Spec source (§3)

- **No new spec numbers.** Exam presets read `lib/portalPresets.ts`. A value we didn't find in the official source shows as "easyPhoto default — not an official limit".
- **Generic presets** make no claims about any authority or marketplace.

## 7. Tests (§4) and the gate (§6)

- **Unit tests:**
  - Step order and settings for each job.
  - KB band.
  - Exact pixels; cm at DPI → pixels.
  - Crop vs fit with padding.
  - JPG/PNG/WebP/PDF output.
  - Name patterns.
  - A file that can't meet its cap reports a fail.
- **End-to-end tests:**
  - 6 mixed files (JPG, JPEG, PNG, HEIC, one tiny, one huge) with each job: under 50 KB JPG; all to PNG (transparency kept); RRB signature preset (140 × 60, published band, 200 DPI); one PDF.
  - On `/tools/background-removal/`: 3 product photos → transparent PNG and white square.
  - The ZIP holds the right number of files and names.
- **Regression:** a single-file drop on each of the three pages behaves exactly as today. Existing tests run unchanged.
- **Full gate:** tsc, vitest, ESLint, build, quality, SEO diff (0 pages), side-by-side at 390 px against production, and a real-browser run on the preview.

## 8. Build order, rollout, rollback

**Build order:**
1. The engine plus reduce/resize on `/tools/resize-kb/`.
2. Convert on `/convert/`.
3. Background on `/tools/background-removal/`.

Each is its own PR, so each can ship as soon as it's ready.

**Rollout:** a local preview of the bulk view for the owner first (UI approval, per the Sep 2026 design feedback). Then PR into dev, the dev preview, and release.

**Analytics:** one event per bulk run, carrying the job, file count, preset or custom, output format and pass count. No file data.

**Rollback:** revert the PR. The single-file path on each page is untouched.
