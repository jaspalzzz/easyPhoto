# Index growth plan (CLAUDE.md §1a), 8 Dec 2026

Owner approval on 8 Dec 2026: grow past the frozen 123 URLs, with Google's
guidelines and AdSense requirements checked at every step. Target: 50k clicks a
month, then 500k. Rules: CLAUDE.md §1a. Background: `docs/competitor-case-study-2026-12.md`.

## What we learned before planning

- **Most of the pages already exist.** Every exam preset has a live page at
  `/exam-requirements/<key>/`, but 40+ of them are `noindex` (in
  `lib/deindexed.ts` and `public/_headers`) because in August they were thin and
  showed no demand. `/tools/pdf-compress/` is also live and `noindex`. So the
  first step is to **upgrade and re-index** these pages, not to add new URLs.
- **The PDF compressor is the biggest single lever.** Semrush, Dec 2026: on pi7,
  "pdf compressor", "pdf size reducer" and "pdf resize" together bring about 6%
  of its organic traffic, about as much as its brand name. On 11zon, "jpg to pdf"
  and "compress pdf" bring about 19%. Our page today is 483 words, with a title
  that lists KB sizes ("50/100/200 KB"), and it says nothing about what
  compression does to text.
- **Exam demand is seasonal.** A page has to be indexed before registration
  opens, so the order follows the exam calendar.

## Order

The dates depend on Google. The December 2026 core update has been rolling
since 24 Nov. Nothing SEO-visible ships until it ends, plus 14 days (§2).

| Release | Pages (at most 3) | Why now |
|---|---|---|
| R-A (first release after the quiet window) | `/tools/pdf-compress/` (upgrade, re-index) · `/exam-requirements/nta/` (JEE Main and NEET UG, both from their current bulletins, or narrowed to NEET) · `/exam-requirements/ctet/` | JEE Main session 2 and NEET UG registration usually open Jan–Mar (to be confirmed from the bulletins) |
| R-B (+2 weeks) | `/exam-requirements/sbi/` (once its notice is checked) · `/exam-requirements/cuet/` · one more that passes the demand bar | Dates to be confirmed from the official notices |
| R-C (+2 weeks) | India Post GDS (needs a new preset and URL, since none exists) · two more from GSC/Bing demand | GDS schedules usually fall in Jan–Mar; a new URL only after R-A shows the upgraded pages get indexed |

Each release is judged in GSC 14 days later. If the re-indexed pages are not
indexed, or site-wide clicks fall, we stop adding pages and find out why.

**Agniveer is out** until a notice publishes upload limits. The RY2027 notice
publishes no photo or signature figures, so the page would rest only on our
defaults (MakeAdsenseTool BLOCKER, 8 Dec).

## Each page, before it is indexed

0. **Demand bar.** The exam needs a named query with real volume (GSC or Bing
   impressions in the last 90 days, or a Semrush/Keyword Planner figure).
   The conducting body must also publish its own photo and signature figures.

1. **Plan (§7):** the GSC/Bing query evidence, the official source (URL and
   date checked), the SEO-visible change, and the tests.
2. **MakeAdsenseTool on the plan.** Fix every BLOCKER and MAJOR.
3. **Build:**
   - Figures only from the official notice, linked with the date we checked
     it. Where a figure isn't published, say so (§3).
   - A working tool step with that exam's limits. Output tests: inside the
     band, the right pixels/format, face and signature intact (§4).
   - At least 250 words of its own (`npm run quality`), **and ≥ 70% unique
     8-word shingles against every sibling, indexed or not.** Report the
     score in the PR.
   - Titles carry a year only after that year's notice has been checked.
   - No shared FAQ templates.
   - Nothing written for Google.
   - **PDF page only:**
     - Say plainly when pages are turned into images (text can't be selected
       afterwards).
     - Never say a file is "under the limit" unless the tool checked it.
     - Drop the KB list from the title.
     - One sentence on how it fits the site: document PDFs that a form
       caps by size. Link only to form-prep pages.
     - FAQs about this task only: text turning into images, signatures
       and stamps, what to do when it still won't fit. No shared "free and
       private" FAQ, and no absolute claims like "100% locally".
4. **Take the page off the noindex lists,** add it to
   `test/fixtures/sitemap-baseline.txt`, and set its sitemap date. All in the
   same PR, with §1a named in the commit message.
5. **MakeAdsenseTool on the built page,** plus a check against Google's spam
   policies (scaled content, doorways) and the AdSense programme policies. Fix
   every BLOCKER and MAJOR. Record the verdict in the PR.
6. **Layout:** at 390 px on a throttled phone, check the gap between ads and
   tool controls in every tool state, and check CLS after a file is picked.
7. **Owner read-aloud pass (§3),** then the full gate (§6). On release day,
   check status.search.google.com and write the update's name, end date and
   end + 14 days in the PR. Then release (owner's yes).
8. **Rollback:** if a page is not indexed within 14 days, or clicks site-wide
   fall, the page goes back on the noindex lists.

## Official specs checked 8 Dec 2026

Read from the official PDFs. Re-check on the day each page is built.

| Exam | Photo | Signature | Other | Source |
|---|---|---|---|---|
| JEE Main 2027 | 10–200 KB JPG, white background, 80% face incl. ears; **live webcam photo too**; no px/cm published | 10–100 KB JPG | Class 10 certificate PDF 50–300 KB | [Bulletin, 24 Oct 2026](https://cdnbbsr.s3waas.gov.in/s3f8e59f4b2fe7c5705bf878bbd494ccdf/uploads/2026/10/202610241890224107.pdf) p. 8. Session 1 closed 22 Nov; Session 2 window "to be notified" |
| NEET UG 2026 (no 2027 bulletin yet) | 10–200 KB JPG, colour or black and white, white background; live photo too | 10–100 KB JPG | finger/thumb impressions: the bulletin says both 10–200 KB and 50–300 KB; certificates PDF 50–300 KB | [Bulletin](https://cdnbbsr.s3waas.gov.in/s37bc1ec1d9c3426357e69acd5bf320061/uploads/2026/02/202602231394640855.pdf) pp. 15–16 |
| CTET (Sept 2026, exam 12–13 Dec) | 10–100 KB JPG, 3.5 × 4.5 cm; no px published | 3–30 KB JPG, 3.5 × 1.5 cm | none | [Bulletin](https://cdnbbsr.s3waas.gov.in/s3443dec3062d0286986e21dc0631734c9/uploads/2026/05/202605111250310617.pdf) |
| Army Agniveer RY2027 | **not published** | not published | 20 printed photos at the rally | Notification (state-hosted copies; JIA site behind a CAPTCHA) |
| India Post GDS (Aug 2026) | 30–100 KB JPG, 320 × 400 px recommended, plain white or light background | notification 20–100 KB vs user manual 20–50 KB (they conflict) | no documents uploaded | [Notification](https://www.indiapost.gov.in/gdsonlineengagement/pdf/descriptive-notification.pdf) para 5 |

What the site has today:
- `nta` preset: the figures match, but it is missing the live-photo
  requirement, NEET's finger/thumb upload and JEE's Class 10 PDF. Its "compare
  the JEE bulletin" note can now cite the 2027 bulletin.
- `ctet` preset: matches. The pixel sizes (350 × 450, 280 × 120) are ours, set
  from the cm sizes, and must be described that way.
- GDS: when the page is built, aim for 20–50 KB, which meets both conflicting
  signature figures, and say why.

## Separate cleanup (outside this plan)

About 100 pages in `lib/deindexed.ts` stay noindex but are linked from
/tools/, about 15 of them PDF tools. To a reviewer that widens the site well
past form photos. This needs its own decision, to 301 or unlink them, before
the next AdSense review. Flagged by MakeAdsenseTool, 8 Dec.

## Not doing

- Per-KB pages ("compress pdf to 100 kb"): they stay retired, and their 301s
  stay in place.
- Name-swapped exam pages, or a page for an exam without its own published rules.
- Reviving any redirected URL.
- Hindi pages (later, as a separate decision).
