# resize-kb against the tools ranking above it (19 Dec 2026)

**Result:** our output is level with the best. We lost on the phone screen:
after a photo was chosen, the KB sizes were out of sight.

## Who ranks above us
Google India, "photo resizer in kb" and "image resizer in kb", desktop, a
signed-in browser: pi7, simpleimageresizer, convert.town, imresizer,
imageresizer.com, reduceimages, resizepixel and a Play Store app. We were not
in the first eight. Search Console, 4–17 Dec: position 6.7 and 7.6.

## Method
Chrome, 390 × 844, touch, 6× slower CPU, 1.6 Mbps down and 750 kbps up. A
3000 × 4000 px, 2.0 MB photo and a 1600 × 700 px drawn signature. One run per
case. Sharpness is SSIM against the original at 600 × 800 px.

| | Photo at 50 KB | Sharpness at 20 / 50 KB | Signature at 20 KB | After choosing a photo |
|---|---|---|---|---|
| easyPhoto | 695 × 926, 48.1 KB | 0.92 / 0.97 | 1600 × 700 | KB buttons at 1,185 px, off screen |
| imresizer | 625 × 833, 48.8 KB | 0.92 / 0.97 | 1600 × 700 | KB box and button in view |
| pi7 | 1200 × 1600, 48.0 KB | 0.81 / 0.95 | 1500 × 656 | KB box in view before choosing |
| simpleimageresizer | 357 × 476, 45.6 KB | 0.90 / 0.95 | 393 × 172, 9.3 KB | about 40 s a photo |
| convert.town | 200 × 230 by default, 35.6 KB | not comparable | 200 × 230, ends cut off | result already made |

resizepixel was opened but not run with photos.

**Correction to `competitor-case-study-2026-12.md`:** pi7's result screen now
says "Compressed on your device. Nothing was uploaded." The case study lists it
as server-side. We have not checked the claim.

## What it led to
- KB sizes before the photo, and the tool before the top ad on phones (PR from
  `feat/resize-kb-sizes-first`).
- **Waiting for the quiet window:** the upload box says "Drop a photo, or click
  to browse" on a phone. The others show a solid "Choose image" button. This is
  page text, so it is SEO-visible.
- **For the owner, in AdSense:** on phones the top unit showed "Discover more:
  Photo Resizer Tool, Image Compression Service, Passport Photo Maker", links
  that invite visitors to leave for other tools.

## Not proven
Nothing here shows that the layout moves rankings. Compare Search Console and
downloads per `tool_start` (the `download` event) 14 days after release.
