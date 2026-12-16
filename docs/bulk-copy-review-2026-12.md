# Bulk resize: wording for the owner's read-aloud (CLAUDE.md §3)

Every sentence a visitor can see in the bulk view on `/tools/resize-kb/`, in the order they meet it. None of it is in the page HTML Google reads: it appears only after a visitor picks two or more photos, or taps "Add more photos" after one.

Read each line aloud. Mark any line to change and say how; the PR waits for this pass before merge.

## 1. Getting into bulk

| Where | Text |
|---|---|
| After one photo is uploaded, next to "New image" | **Add more photos** |
| While the bulk view loads | Opening 6 images… |

## 2. Top of the bulk view

| Where | Text |
|---|---|
| File count | 14 images · 27.02 MB |
| Buttons | **Add more** · **Start over** |
| On a phone with more than 50 photos | That's a lot of photos for a phone. A computer is faster. Keep this tab open until it finishes. |

## 3. Settings

| Label | Choices or hint |
|---|---|
| QUICK SETTING | Custom (set below) |
| General | Each under 20 KB (JPG) · Each under 50 KB (JPG) · Each under 100 KB (JPG) · Each under 200 KB (JPG) · Convert all to PNG · Convert all to JPG · Convert all to WebP · Square 1000 × 1000, white edges (JPG) · All in one PDF |
| Exam and ID forms | e.g. RRB · Signature, UPSC · Photo, PAN Card · Signature (names come from each exam's record) |
| Under an exam choice | Checks size and KB only, not the face, background or ink. Open the files and check them before you upload. Verified 13 Oct 2026 · RRB CEN 06/2026 … · official source |
| SIZE | Keep each image's size · Exact pixels · Printed size (cm or mm) |
| SAVE AS | JPG files · PNG files · WebP files · One PDF (every image on its own page) |
| WIDTH (PX) × HEIGHT (PX), or (cm/mm), UNIT, AT DPI | — |
| IF AN IMAGE IS A DIFFERENT SHAPE | Crop to fill (trims the edges) · Fit inside (adds white edges) — for PNG/WebP: "adds transparent edges" |
| EACH UNDER (KB) — for a PDF: PDF UNDER (KB) | placeholder: No limit |
| EACH AT LEAST (KB) (JPG only) | placeholder: Optional |
| DPI IN THE FILE (JPG only) | Leave as is · 72 · 100 · 150 · 200 · 300 |
| FILE NAMES | Keep the original names · Number them |
| NAME BEFORE THE NUMBER | photo |

## 4. Messages when a setting can't work

- Type the width and height as whole pixels from 1 to 10,000.
- Type the width and height in cm, more than 0 and up to 100.
- Type the DPI as a whole number from 1 to 1200.
- That size at that DPI is too large to make. Lower the DPI or the size.
- Type the maximum as whole KB from 1 to 1,00,000, or leave it empty.
- A minimum size works for JPG files only.
- Type the minimum as whole KB, or leave it empty.
- The minimum must be smaller than the maximum.
- DPI can be written into JPG files only.
- Type a name for the files, such as photo.

## 5. Running

| Where | Text |
|---|---|
| Main button | **Process 14 images** — for a PDF: **Make one PDF of 14 images** |
| While running | **Stop** · 3 of 14 done. Everything stays on this device. |
| If the run crashes | Something went wrong while processing. Close other tabs and try again, or try fewer images at a time. |

## 6. Results

| Where | Text |
|---|---|
| Summary | **13 of 14** ready · 627.68 KB in all · 1 need a look |
| ZIP button | **Download all as ZIP** — when some failed: **Download 13 ready files as ZIP** |
| ZIP failed | Couldn't make the ZIP. Download the files one by one below, or try fewer images. |
| Row | IMG_2041.jpg · 1095×1461px · 48.04 KB |
| Photo shrunk on a phone | Made smaller from 3000×4000px so this phone doesn't run out of memory. For full size, use a computer. |
| Photo shrunk on a computer | Made smaller from 6000×4000px, the largest this tool handles in a browser. |
| Quality dropped a lot | Quality had to drop a lot to fit. Open it and check it's still clear. |
| Unreadable file | Couldn't read this file. Re-export it as JPG or PNG from your gallery, then add it again. |
| JPG/WebP over the limit | Couldn't get it under 20 KB without it turning blurry. Try a larger limit or a smaller size. |
| PNG over the limit | Couldn't get this PNG under 20 KB at this size. Try JPG, a larger limit or a smaller size. |
| Browser can't make WebP | This browser can't save WebP files. Pick JPG or PNG, or try another browser. |
| Before a run | See the 14 files |

## 7. PDF results

| Where | Text |
|---|---|
| Summary | 13 pages · 173.31 KB |
| Button | **Download the PDF** |
| PDF over the limit | The PDF couldn't get under 200 KB with every page still readable. Try a larger limit or fewer images. |
| Pages left out | Left out because they couldn't be read: broken.jpg |
| No page readable | Couldn't read any of these files. Re-export them as JPG or PNG from your gallery, then add them again. |
| Quality dropped on pages | Quality had to drop a lot on some pages to fit. Open the PDF and check every page is still clear. |
