# Traffic plan, Dec 2026: right file first time, then CTR

Written 4 Dec 2026 for the owner's ask of the same day: "Now with ads we have
to focus on the traffic, visitors and SEO. Make this tool more powerful so that
we can boost the income." No new pages (CLAUDE.md §1). Tool behaviour first:
Google can't see it, so it can ship any time (§2). Snippet experiments wait
until the December 2026 core update has finished, plus 14 days.

## Where we are (GSC, 28 days to 1 Dec 2026)

- **9,178 Google clicks** (date report), about 300 a day. The ≥ 5,000 a month
  target is met; the job now is to grow it and keep it through the December
  core update.
- Clicks are concentrated on five pages: `/tools/photo-with-name-date/`
  (2,693 clicks, position 4.7), `/exam-requirements/rrb/` (2,287, 60,714
  impressions, position 6.4), `/blog/voter-id-photo-requirements-2026/` (534),
  `/` (370) and `/tools/signature-crop/` (336).
- The RRB page's searches are nearly all about the **signature**: "rrb ntpc
  signature size" (6,963 impressions), "rrb signature size" (4,022), "rrb
  signature resize/resizer" (4,041 between them, positions 7–8). RRB captures
  the photo live, so the signature is the only file the visitor brings.
- Most snippets were rewritten on 13–15 Oct and went live on 22 Oct (#146).
  The release watch (`gsc-watch/reports/2026-12-03.md`) rates that release
  LIFTED, with clicks per day 154 → 333. Those pages are not retitled again
  here.

## A. Tool behaviour: ship any time, in this order

### A1. Exam-page signatures: whiten grey paper before cleaning (build first)

- **Problem (real failure, reproduced 4 Dec).** A phone photo of a signature
  on paper has grey paper (luma about 150–200). On `/exam-requirements/rrb/`
  at 390 px, such a photo (3000 × 2000, paper luma ~196) comes out as a
  140 × 60 JPG of 30.00 KB, so size and pixels pass. But:
  - the paper stays **grey** (luma 215–245 across 4,619 of the 8,400 pixels);
  - the signature fills only about a quarter of the width, with **60 ink
    pixels**, because auto-crop kept the whole sheet.

  RRB's own list of rejection faults includes "a non-white background" and "a
  blurred or partly hidden signature".
- **Cause.** `SignatureWorkflowTool` treats anything darker than a fixed luma
  of 200 as ink (`SIGNATURE_CLEAN_DEFAULTS.threshold`). Grey paper falls below
  200, so the whole sheet counts as ink: it stays opaque, auto-crop finds no
  margin, and the grey goes into the JPG. `lib/paperFlatten.ts` already fixes
  exactly this. It has done so since 13 Oct for the merge tool (db4f2f6) and
  the signature-crop page, but this workflow never got it.
- **Where.** `SignatureWorkflowTool` runs the signature tab on every
  `/exam-requirements/*` page (RRB, SSC, PAN, driving licence, …) and on
  `/tools/signature-cleaner/` and `/tools/signature-resize/`. Together that is
  well over half of our clicks.
- **Change.** Whiten the paper (`whitenPaperOnCanvas`) once per uploaded
  image, before the existing clean step. Cache the result so slider changes
  don't redo it. White scans are already white, so they come out the same.
  - Coloured ink keeps its colour; the existing ink controls still apply.
  - Code: lazy-loaded the same way as in the merge tool, so nothing is added
    to first-load JS.
- **SEO-visible impact.** None. Processing only runs after an upload, and no
  label changes. The SEO diff (§6.3) must show 0 pages changed.
- **Performance.** One pass over the image after upload. Images over 2,500 px
  are already downscaled (2500 × 1667 in the test above). The paper map is
  built from a copy 16× smaller. To be measured at 4× CPU throttle on the
  local export; target under 400 ms added once per upload. First-load JS:
  +0 KB (dynamic import).
- **Spec source.** No spec numbers change. Size, pixels and format stay as in
  `lib/portalPresets.ts` (RRB: CEN 06/2026, checked 13 Oct 2026). The
  white-background and blur rules come from the same notice's signature
  section.
- **Tests.**
  - A unit test on the pipeline: a grey-paper signature canvas → after
    cleaning, background white, bbox tight. It must fail on the old code.
  - An e2e test like `signature-crop-paper.spec.ts`: RRB page, grey-paper
    phone photo → JPG 140 × 60, 30–49 KB, under 2% grey pixels, ink filling
    most of the width. It must fail on the old code (today: 55% grey).
  - Regression: a white scan gives the same KB and pixels as before on RRB,
    SSC, PAN and driving licence.
  - Full gate §6, including side-by-side at 390 px against production.
- **Rollback.** Revert the one commit. Nothing else depends on it.

### A2. Voter ID: an option for Form 6 proof documents (needs one fact from the owner)

- **Problem.** People land on `/exam-requirements/voter-id/` wanting to resize
  the age or address **proof**, not the photo:
  - "voter card document resize" (178 impressions), "voter document resize"
    (115), "voter id document resizer" (79), "document resize for voter id"
    (27), "voter id card document resize" (19);
  - about 420 impressions in 28 days, at positions 7–8.

  One query is the portal's own field text, pasted: "proof of date of birth
  (document size maximum 2mb,.jpg,.png, …". Today the page's tool would crop
  a document to the 3.5 : 4.5 photo shape.
- **Change.** A "Proof document" choice in the voter page's tool:
  - no crop and no face check;
  - the whole page kept readable;
  - brought under the portal's limit in the formats its field accepts.
- **Blocker (§3).** ECI's Form 6 guidelines PDF gives no upload size or
  format (re-read 4 Dec). The field text is only visible inside the logged-in
  Voters' Service Portal. **Needed from the owner:** a screenshot of the Form 6
  document-upload field, dated. Without it this item does not start.
- **SEO-visible impact.** The new choice's label is text in the built HTML,
  so it waits for the quiet window, together with one line on the page.
- **Risk.** Visitors would upload photos of identity documents. Processing is
  local, but after the AdSense rejections of 23 Nov (#179 retired the
  ID-reading pages) the owner should decide whether this topic is worth it.
- **Rollback.** Revert; the photo tool is unchanged.

### A3. Phone-photo inputs in the output audit

- **Problem.** `npm run audit:outputs` checks KB and pixels with clean
  fixtures, so A1's failure passed it with "0 output failures in 303 runs".
- **Change.** Add two phone-style fixtures (grey-paper signature, a large
  12 MP JPG) and a "background is white" check for signatures. Test code
  only.
- **SEO-visible impact.** None. **Rollback:** revert.

**Done 4 Dec (A3 PR):**
- New input "phone photo, grey paper".
- New checks on every signature file:
  - "white background" (≤ 10% grey pixels);
  - "ink visible" (ink ≥ 20% of the non-white pixels and ≥ 0.2% of all pixels,
    across ≥ 50% of the width).
- The "very wide" fixture's stroke now follows a real phone photo (~1/150 of
  the signature's length).

**Seen, not acted on.** A hairline signature fades to a grey line with no
ink-dark pixel in small frames such as RRB's 140 × 60: 3 px strokes on a
1,800 px wide image, about 1/480 of its length. The tool gives no warning. A
0.5 mm pen photographed at 12 MP gives about 1/150, which passes on every
exam, so no change is planned unless a user reports it.

### Not now

- **A DOB line on the name and date tool.** "passport size photo with name
  and date of birth": 195 impressions in 28 days, already at position 2. §3
  requires an official notice that asks for a date of birth on the photo, and
  none is on file. If the owner knows one, it moves up.

## B. SEO-visible experiments: after the quiet window

The December 2026 core update was pre-announced on 24 Nov and has not started
rolling (status.search.google.com, checked 4 Dec: no rollout update yet). The earliest slot is **14 days after it
finishes**, likely mid-January. One page per release, one variable, with a
GSC baseline noted on release day and judged after ≥ 14 days. Each title gets
the owner's read-aloud pass before merge.

| # | Page | Evidence (28 days) | Experiment | Why this page |
|---|---|---|---|---|
| ~~B1~~ | `/blog/pan-card-photo-size/` | Dropped 4 Dec | — | Impressions fell from 5,603 to ~400 a week after Google moved PAN searches to `/exam-requirements/pan/` (late Oct); see `docs/experiment-b2-voter-id-title-2026-12.md` |
| B2 (first) | `/exam-requirements/voter-id/` | 6,971 impressions, CTR 2.45%, position 7.2. Resize queries: 3,812 impressions at CTR 1.9% | Title leads with "Resizer" like the H1 (15 Oct): `Voter ID Photo Resizer: Form 6 JPG up to 2 MB` | Full plan in `docs/experiment-b2-voter-id-title-2026-12.md` |
| B3 | `/tools/signature-resize/` | 1,059 impressions, position 13.2 | Title from Phase 1 | Lowest priority: at position 13, the title isn't the main problem |

**Not touched:** RRB, resize-kb, merge, name and date, and the PAN exam page.
Their snippets were rewritten in October and RRB's clicks are up seventeen-fold
since; a change now would muddy the 22 Oct read and risk the page that grew most.

## Order and measurement

1. **A1** now. PR into `dev`; it rides the next release, which can ship
   before the core update because nothing changes for Google.
2. **A3** in the same release (test code only).
3. **A2**, once the owner sends the Form 6 field screenshot and decides on the
   AdSense risk. Built now, shipped after the window in its own release (not with B2).
4. **B2, then B3**, one per release after the window (B1 dropped 4 Dec).

Measured by: the existing analytics events on the signature tab
(`tool_success` per `tool_start`, before and after A1), the
release watch for B, and the weekly log.


## C. Next 10,000 clicks a month (owner, 8 Dec: "Want huge traffic. Now traffic == money")

**Where we are.** GSC for 8 Nov to 7 Dec 2026 shows **8,702 clicks** and **218,259 impressions**, about 300 clicks a day.

The bulk tools went live on 8 Dec in #225. The December 2026 core update is still rolling, so everything Google reads waits for it to end, plus 14 days. Tool work ships any time.

**Where the clicks are left, by search topic (30 days):**

| Topic | Impressions | CTR | Position | What a top-3 spot is worth |
|---|---|---|---|---|
| Resize to KB ("photo resizer in kb", "resize image in kb", "photo in kb") | 34,186 | 1.8% | 7.5 | ~+2,800 clicks a month (about 10% CTR at 1–3) |
| Signatures (RRB signature size, add signature to photo, merge) | 40,753 | 3.9% | 6.9 | ~+2,500 |
| PAN photo and signature size | 4,886 query + 14,181 page | 0.6–1.0% | 7.6–8.6 | ~+800 |
| Driving licence (Sarathi) | 8,818 page | 1.3% | 6.2 | ~+400 |

These pages sit at positions 6–8. Their snippets already state the answer (PAN: "photo 3.5 × 2.5 cm, max 20 KB; signature 2 × 4.5 cm, max 10 KB"). So the gap is rank, not wording. Rank moves with:
- a page that does the job better than the pages above it;
- links;
- the page showing that it covers what people search for.

**Decided order (one page per release, about 2 weeks apart, each with a noted GSC baseline):**

1. **R1, the first release after the window: /tools/resize-kb/ bulk text.** Draft PR `feat/seo-resize-kb-bulk`; wording in `docs/copy-review-resize-kb-bulk-text-2026-12.md`.
   - The tool is now the only free, no-upload bulk KB resizer. imageresizer.com stops at 5 files.
   - The page text has to say so, to rank for the head terms and for the "bulk / multiple" searches we get none of today.
   - Move `TOOL_UPDATED["resize-kb"]` in `app/sitemap.ts` to the release day, with the owner's approval (§1).
2. **R2: B2, the voter ID title** (`docs/experiment-b2-voter-id-title-2026-12.md`).
3. **R3: /convert/ and /tools/background-removal/ bulk text.** Same pattern as R1, one page per release.
4. **R4: the /tools/resize-kb/ title**, only after R1 has been read at 14 days: one variable at a time.

**Now, nothing Google reads changes:**
- **Off-site.** One YouTube Short for the bulk resizer: 100 photos to 50 KB in one go, phone screen recording. It joins the Shorts plan's phase 2 ("one Short per site tool"). Shorts link to the tool page and bring both visits and links.
- **Bing.** Submit the sitemap after each release (`npm run indexnow` with the changed URLs).
- **Measure.** Release watch for #225: `bulk_*` tool events per day, and whether /tools/resize-kb/ engagement holds.
