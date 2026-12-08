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
| R-A (first release after the quiet window) | `/tools/pdf-compress/` (upgrade, re-index) · `/exam-requirements/nta/` (JEE Main and NEET UG) · `/exam-requirements/army-agniveer/` | JEE Main session 2 and NEET UG registration usually open Jan–Mar; Agniveer CEE registration usually Feb–Apr (to be confirmed from the notices) |
| R-B (+2 weeks) | `/exam-requirements/ctet/` · `/exam-requirements/sbi/` · `/exam-requirements/cuet/` | Exam dates to be confirmed from the official notices |
| R-C (+2 weeks) | India Post GDS (needs a new preset and URL, since none exists) · two more from GSC/Bing demand | GDS schedules usually fall in Jan–Mar; a new URL only after R-A shows the upgraded pages get indexed |

Each release is judged in GSC 14 days later. If the re-indexed pages are not
indexed, or site-wide clicks fall, we stop adding pages and find out why.

## Each page, before it is indexed

1. **Plan (§7):** the GSC/Bing query evidence, the official source (URL and
   date checked), the SEO-visible change, and the tests.
2. **MakeAdsenseTool on the plan.** Fix every BLOCKER and MAJOR.
3. **Build:**
   - Figures only from the official notice, linked with the date we checked
     it. Where a figure isn't published, say so (§3).
   - A working tool step with that exam's limits. Output tests: inside the
     band, the right pixels/format, face and signature intact (§4).
   - At least 250 words of its own (`npm run quality`).
   - No shared FAQ templates.
   - Nothing written for Google.
   - **PDF page only:**
     - Say plainly when pages are turned into images (text can't be selected
       afterwards).
     - Never say a file is "under the limit" unless the tool checked it.
     - Drop the KB list from the title.
4. **Take the page off the noindex lists,** add it to
   `test/fixtures/sitemap-baseline.txt`, and set its sitemap date. All in the
   same PR, with §1a named in the commit message.
5. **MakeAdsenseTool on the built page,** plus a check against Google's spam
   policies (scaled content, doorways) and the AdSense programme policies. Fix
   every BLOCKER and MAJOR. Record the verdict in the PR.
6. **Owner read-aloud pass (§3),** then the full gate (§6), then the release
   (owner's yes).

## Not doing

- Per-KB pages ("compress pdf to 100 kb"): they stay retired, and their 301s
  stay in place.
- Name-swapped exam pages, or a page for an exam without its own published rules.
- Reviving any redirected URL.
- Hindi pages (later, as a separate decision).
