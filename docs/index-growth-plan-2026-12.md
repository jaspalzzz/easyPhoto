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
| R-A (first release after the quiet window) | `/tools/pdf-compress/` (upgrade, re-index) · `/exam-requirements/nta/` (JEE Main and NEET UG, both from their current bulletins, or narrowed to NEET) · one of CTET / SBI, whichever has a current official notice that publishes photo and signature figures | JEE Main session 2 and NEET UG registration usually open Jan–Mar (to be confirmed from the bulletins) |
| R-B (+2 weeks) | the other of CTET / SBI · `/exam-requirements/cuet/` · one more that passes the demand bar | Dates to be confirmed from the official notices |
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
