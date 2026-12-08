# Competitor scan: imageresizer.com vs easyPhoto (7 Dec 2026)

The owner's ask, 7 Dec 2026: focus on traffic, SEO (organic) and features that
can "blast" the site, now that ads earn. imageresizer.com gets millions of
visits; we are not near 100K. Find where we lag and what we're missing.

## 1. imageresizer.com in numbers

All figures come from their public sitemap and pages (fetched 7 Dec 2026), except where a line says otherwise.

| | imageresizer.com | easyPhoto |
|---|---|---|
| Age | "Since 2012" (14 years) | 2026 |
| Domain | Exact match for the head term "image resizer" | Brand name |
| Visits per month | **~8.6 million** (Semrush estimate, Sep 2025): 57% Google organic, 31% direct. Top audience: **India**, then the US and Pakistan | ~8,100 Google clicks in 28 days (GSC, to 5 Dec 2026), ~300 a day |
| Indexed URLs | **30,795** | 123 (frozen, CLAUDE.md §1) |
| Languages | 16 (Spanish, Bengali, Japanese, etc.; no Hindi) | English |
| Distinct tools per language | ~40 core tools, plus **860 "X to Y" converter pages** (PDF, Word, RAW, HEIC, etc.) | 16 tool pages, 12 exam pages, passport/visa makers, 28 blog posts |
| Meme generator | 1 tool, plus **15,003 meme-template pages** | — |
| Page quality | Thin: 350–900 words, the same feature blocks on every page, no JSON-LD | Official sources, per-exam specs, JSON-LD |
| Privacy | **Uploads to their servers** ("deleted within 6 hours") | Everything stays in the browser |
| Money | Ads, plus Pro at $6.99/month and Ultra at $9.99/month. Free plan: batch of 5, 10 MB, 10 premium images a day | Ads (live 2 Dec) |
| Network | Sister products cross-linked on every page: ClipSnap (AI editor), ProPDF, PhotoJoiner, plus mobile apps | — |
| AI | Background remover, upscaler, magic eraser, generative fill (through ClipSnap) | Background removal, face centring, in-browser |

**How they get millions.** Five things together:
- 14 years of links and brand searches;
- an exact-match domain for the biggest generic query;
- generic intent: anyone resizing anything;
- 30,000 URLs, many templated or programmatic (format pairs, meme templates);
- 16 languages.

Most of their traffic comes from the head terms "image resizer", "resize image" and "compress image", not from the long tail.

## 2. Where we lag

1. **Head terms.** We already rank on page 1 for the KB queries that are our version of their head term. CTR there is about 1%, because we sit at position 5–8:

   | Query (28 days) | Impressions | Clicks | Position |
   |---|---|---|---|
   | photo resizer in kb | 2,065 | 24 | 7.8 |
   | photo in kb | 1,553 | 18 | 5.7 |
   | resize image in kb | 1,043 | 13 | 7.6 |
   | kb resize | 1,007 | 5 | 6.8 |
   | image resizer in kb | 740 | 11 | 8.4 |

   All generic resize/compress queries together: 16,064 impressions, 187 clicks, position 7.5. Moving these to the top 3 is the single biggest SEO gain we can reach without a new page.
2. **Batch.** They resize many photos at once (5 free, then paid). We do one at a time.
3. **Documents and PDF.** Indian forms ask for documents as PDF under 100–500 KB. They link out to ProPDF. We have JPG→PDF, PDF→JPG and PDF-merge code, but those routes were retired in the 25 Jul clean-up, and no indexed page offers it.
4. **Brand, links and direct traffic.** They get 31% direct visits and years of links. We have 5 directory listings (14 Oct) and no editorial links yet.
5. **Languages.** They have 16, but none is an Indian language except Bengali. India is their biggest audience, and Hindi is open ground.

## 3. What we will NOT copy

- **The 30,000-URL model.** Format-pair pages, meme-template pages and per-language copies of thin pages are exactly the programmatic pages that got us demoted on 25 Jul 2026. Their 14 years of trust absorbs it; ours wouldn't. CLAUDE.md §1 and the 2 Nov site identity (photo and signature prep for Indian online applications, no generic tools) stay.
- **Uploads, accounts and paywalls.** "Nothing leaves your browser, free, no limit" is the one claim they can't make. We keep it and say it louder.
- **Meme, collage, colour picker, RAW and Office converters.** These are off-identity, and their audience isn't filling forms.

## 4. The plan (decided)

Order: features first, because tool behaviour is invisible to Google and can ship during the December core update (§2). Then snippet work once the quiet window ends. Off-site runs alongside.

### F1. Batch resize to a KB limit on /tools/resize-kb/ (build first)

- **What.** Drop many photos at once and set one KB target (20/50/100/200 KB, or your own). Each file comes out under the limit, then download them as one ZIP or one by one. Free, private, no cap.
- **Why.** It matches their best paid feature for free. Cafés and CSC operators handle many applicants a day, and that brings repeat and direct visits.
- **SEO-visible:** none. The batch view appears only after a multi-file drop; the static HTML doesn't change. Performance: the ZIP code is lazy-loaded, so first-load JS stays at +0 KB.
- **Page:** /tools/resize-kb/ already exists.

### F2. Documents to a PDF under a KB limit, inside the Exam Application Kit

- **What.** Add a step in /tools/exam-package/: photos of certificates or scans become one PDF under the form's limit (100/200/300/500 KB). An existing PDF can also be squeezed under a limit.
- **Why.** "pdf size reduce to 200kb" is one of India's biggest form searches, and nothing on our site answers it.
- **Code.** Reuses JpgToPdfTool and PdfMergeTool (already in the repo).
- **SEO-visible.** The tool can ship behind the upload any time. Any new visible text (step label, how-to lines) waits for the quiet window and the owner's read-aloud pass (§3).

### S1. Snippet experiment on /tools/resize-kb/ (after the core update + 14 days)

- **What.** One page, one variable (§2). The title and meta lead with the KB targets people type ("photo resizer in kb, 20/50/100 KB"). The plan follows the October cluster work in docs/gsc-keyword-clusters-2026-10/.
- **Baseline.** The query rows above.
- **Earliest date.** The December 2026 core update is still rolling (since 24 Nov), so this ships at the earliest 14 days after it ends.

### S2. Internal links to /tools/resize-kb/ (with S1)

- **What.** Link to the resize page from the five pages that earn most of our clicks: /tools/photo-with-name-date/, /exam-requirements/rrb/, the Voter ID blog post, the home page and /tools/signature-crop/.
- **Rules.** These are SEO-visible: the same window, and one release.

### T1. Off-site, alongside

- **Shorts.** One YouTube Short per tool (phase 2 of the Shorts plan), starting with batch resize once F1 is live.
- **Editorial links.** Pitch the "nothing leaves your browser" angle to Indian exam-prep and govt-job blogs, as the 14 Oct backlink plan says.
- **Bing.** IndexNow on each release.

### Later (owner decision when we get there)

- **Hindi interface toggle.** No new URLs and not indexed, so it helps visitors, not SEO. It needs a change to the English-only copy rule.
- **Any new indexed page.** For example, a form-focused "PDF under 200 KB" page. That needs the owner's explicit approval under §1. Revisit only after F2 shows demand on the existing page.

## 5. Realistic targets

- **Not realistic:** matching 8.6M visits. That rests on 14 years and generic intent.
- **Realistic by March 2027:**
  - 300 → 1,000 Google clicks a day: resize-kb into the top 3 for the KB queries, plus F1 and F2 bringing repeat visits;
  - plus direct and returning visitors from batch users.
- **Measure.**
  - GSC weekly row (§8).
  - AdSense per-unit report at the ~16 Dec review.
  - A batch-use event in analytics once F1 ships.

## Sources

- **imageresizer.com:** /sitemap.xml (7 sub-sitemaps, 30,795 URLs), /, /resize-jpg, /bulk-resize, /crop-image, /image-enlarger, /pricing and /changelogs, fetched 7 Dec 2026.
- **Semrush:** [imageresizer.com overview](https://sv.semrush.com/website/imageresizer.com/overview), September 2025 estimate.
- **Our data:** Google Search Console, sc-domain:easyphoto.in, last 28 days to 5 Dec 2026 (query and date reports), and `gsc-watch/reports/2026-12-03.md`.
