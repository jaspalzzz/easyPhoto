# Competitor case study and the road to 50,000 clicks a month (8 Dec 2026)

**The ask (owner, 8 Dec 2026):** "imageresizer.com has a million views monthly. Check how they are doing, case study and reverse engineer that. Search more competitors, take notes. I want minimum 50k clicks per month."

This follows `docs/competitor-scan-imageresizer-2026-12.md` (7 Dec) and goes deeper.

**Sources:** all figures come from public pages fetched on 8 Dec 2026 (sitemaps, page HTML, Semrush public overview pages for October 2026) and from our own Google Search Console. Raw notes were taken in the session scratchpad. Items marked *(inferred)* are judgement, not measurement.

## 1. Where we are

| | easyPhoto, 8 Nov – 7 Dec 2026 |
|---|---|
| Google clicks | **8,702** (about 300 a day) |
| Impressions | 218,259 |
| Indexed pages | 123 (frozen, CLAUDE.md §1) |
| Biggest pages | /tools/photo-with-name-date/ 3,050 clicks · /exam-requirements/rrb/ 1,897 · /blog/voter-id-photo-requirements-2026/ 590 · / 394 · /tools/sign-image/ 385 |

**The ceiling of the frozen index.** Our impressions sit almost entirely on page 1:
- 67% are at positions 5–8;
- under 6% are at positions 10–50.

If every query where we already show on page 1 reached an average top-3 CTR (~12%), the visible query rows would give about 13,400 clicks a month. Scaled up for the queries Google hides (query rows cover 118k of 218k impressions), that is **about 25,000 a month**.

**So better ranking alone gets us to roughly half the target.** The other half needs searches we don't appear for today.

## 2. imageresizer.com, reverse-engineered

| | |
|---|---|
| Traffic | **7.46M visits a month** (Semrush, October 2026). India 38.6% (2.88M), US 26.8%. Google organic 45%, direct 27% |
| Where the traffic comes from | **5 generic keywords make up ~69% of their India organic traffic:** "image resizer" (#1, 1.22M searches), "resize image" (#1, 1.22M), "photo resizer" (#2), "photo compressor" (#2), "compress image" (#2) |
| Pages | 30,795 URLs: 24 real tool pages × 16 languages, 860 "X to Y" converters, 15,003 meme templates |
| India-specific pages | **None.** No KB pages, no exam, PAN, passport or signature pages. "Max file size in KB" is a field inside the tool |
| Page quality | Homepage 367 words, no JSON-LD anywhere, six stock benefit boxes. The tool is the first thing under the H1 |
| Links | 7.95K referring domains, 1.72M backlinks. Sitewide followed footer links from **freeconvert.com** (51M visits a month, the same owner, TRMedia, Toronto) plus clipsnap.com and propdf.com |
| Processing | Uploads to their servers (deleted after 6 h). Free plan: 10 images a day, 5 per batch. Pro $6.99, Ultra $9.99 |
| Ads | Google Ad Manager + Prebid (Criteo, Rubicon, Media.net and others), not AdSense |
| Age | Since 2012–13 |

**How they actually win, ranked:**
1. An exact-match domain for the biggest generic searches.
2. Thirteen years of age and links.
3. A sister-network link farm (FreeConvert).
4. Habit and direct visits.
5. The long tail (converters, memes, languages), probably a small share *(inferred)*.

**What we can't copy:**
- the domain;
- the age;
- the 51M-visit sister network;
- the 30,000 thin URLs (that is what demoted us on 25 Jul 2026).

**What we can copy:** a few head pages done very well, with the user's exact job in the title and H1 and the tool first.

**What they leave open:**
- everything specific to Indian forms (zero exam, PAN or signature pages);
- Hindi;
- JSON-LD;
- in-browser privacy;
- no daily cap.

## 3. The competitors that actually take Indian form searches

| Site | Traffic (Semrush, Oct 2026) | Page model | Processing | Note |
|---|---|---|---|---|
| **pi7.org** | **14.64M, #357 in India** | 191 hand-picked pages: ~30 per-KB, pixel/cm (140×60, 200×230, 3.5×4.5 cm), exam pages (SSC, PAN, UPSC, NEET, GATE, TNPSC), signature makers in Hindi/Marathi/Tamil | Server (30 min) | The widest Indian form toolset. No schema or FAQ, heavy Ezoic ads, paid ad-free tier at ₹49/month |
| iloveimg.com | 40.22M (#844 in India) | ~65 tools × 25 languages | Server | Generic. No KB target, no form specs |
| **11zon.com** | 6.2M (#1268 in India) | 16,573 English URLs: 16 wordings × every KB value 1–1,024, plus 55 languages including Hindi and 8 Indian languages | Server | Pure programmatic. Product + AggregateRating markup on a free tool (risky) |
| simpleimageresizer.com | 4.66M | KB and SSC CHSL pages, app, extension | Upload *(inferred)* | Thin India content |
| reduceimages.com | 4.4M | One page | Server | Brand recall only |
| resizepixel.com | 3.04M | 24 per-KB pages of ~180 words | Server | Thin pages still rank |
| **imresizer.com** | 1.25M (#5478 in India) | 681 URLs: 67 per-KB, ~200 size pages, ~70 passport countries, 19 India exam pages, 42 blog posts | In-browser | **Closest to us.** 2,000-word pages, 18-question FAQPage schema |
| onlineresult.in | n/a | 72 resizer pages inside a 8,200-URL exam-content site; Hindi versions indexed | In-browser | One long page per exam |
| docset.in | n/a | 62 exam/ID presets (year-tagged, e.g. rrb-ntpc-2026), all mirrored in Hindi (/hi/) | Upload | Technical bugs (two H1s, Hindi pages say lang="en") |
| examdetail.in | n/a | 58 exam presets inside 333 exam pages | In-browser | Small |
| passport-photo.online, makepassportphoto.com | 584K / 119K | India document pages (PAN, NEET postcard, DL, OCI) | Server, **paid download** | We are free |
| remove.bg | — | **Shut down: since 8 Dec 2026 it 301-redirects to Canva** ("remove_bg_sunsetting") | — | Its demand is now open |

**Patterns, ranked by likely traffic impact:**
1. **One page per exam or ID document is how Indian form searches are won.** pi7, imresizer, docset, onlineresult and examdetail all have 19–60 of them. We have 11. Our own proof: /exam-requirements/rrb/ went from 7 to 124 clicks a day after its October rewrite.
2. **Exact-KB pages carry the "resize image to 20 KB" long tail** for 11zon, imresizer and resizepixel, even when thin. We had these and retired them after the July demotion (see `no-programmatic-pages`). We will not bring them back: our recovery is too young to bet on a pattern Google punished us for.
3. **Hindi is open ground.** Only docset (buggy), onlineresult and 11zon have Hindi pages; the biggest generic sites have none.
4. **Clean structured data** (WebApplication, FAQPage, HowTo, Breadcrumb) sets the newer sites apart. We already have it.
5. **"No upload" is now normal among newer Indian sites.** It sets us apart from the giants, not from the newcomers.
6. **Specs disagree from site to site.** Example: the RRB signature limit is quoted as 10–40, 10–20 or 30–49 KB. Official-notice citations with dates, which we have, are a trust edge few sites have.
7. **PDF under a KB limit has huge demand and we have no indexed page for it.** Google autocomplete for India: "compress pdf to 200kb / 500kb / 100kb", "pdf size reducer 200 kb", "image to pdf under 200kb", "jpg to pdf 200kb".

## 4. The plan to 50,000 clicks a month

**Path A: stay at 123 pages.** Rank what we have:
- /tools/resize-kb/ bulk text (#226);
- title experiments, one page at a time;
- links.

**Ceiling: about 20–25k a month.** This runs regardless of the decision below.

**Path B: grow the index carefully (needs the owner's approval, CLAUDE.md §1).** Same quality bar as RRB, never templated:

| Step | What | Evidence of demand | Est. clicks/month once ranking *(inferred)* |
|---|---|---|---|
| B1 | **New exam pages, 3 per release:** India Post GDS, CTET, NEET, JEE Main, SBI PO/Clerk, Agniveer, TNPSC, APPSC, KVS, CUET. Each has the official notice linked and dated, the tool set to the spec, and ≥250 words of its own (quality gate) | Autocomplete: "gds photo and signature resizer", "ctet photo size", "jee main photo size in kb", "sbi po photo resizer", "agniveer photo size" | 500–3,000 each in season; RRB alone does ~3,700 |
| B2 | **One "PDF under a KB limit" tool page.** Compress an existing PDF or make one from photos, under 100/200/500 KB. The code already exists (#224 documents PDF, `lib/documentsPdf.ts`) | "compress pdf to 200kb" family, the top Indian form-document search | 5,000–15,000 |
| B3 | **Background removal for passport/exam photos.** No new page: retitle and expand /tools/background-removal/ while remove.bg's searchers look for a replacement | remove.bg shut down 8 Dec | 1,000–5,000 |
| B4 | **Hindi**, later: an interface toggle first (no URLs), then Hindi exam pages only if the owner lifts English-only | Competitors with Hindi pages rank for them | open |

**Roughly:** Path A ~22k, plus 10 exam pages ~10–15k, plus the PDF tool ~5–15k, plus background ~2–5k. That gives **~40–55k a month in 6–9 months** *(inferred)*.

**Rules that still apply:**
- each new page needs ≥250 words of its own and an official source (§1, §3);
- at most 3 new pages per release, with a GSC check 14 days after each;
- nothing SEO-visible until the December 2026 core update has ended, plus 14 days;
- owner read-aloud before every merge.

**Off-site, all along:**
- one YouTube Short per tool (bulk resize first);
- editorial links from exam-prep blogs ("no upload, official specs");
- Bing via IndexNow.

## 5. Decision needed from the owner

Path B adds URLs to the frozen index, which only the owner can approve (CLAUDE.md §1). Two parts of CLAUDE.md would need rewording:
- §1 bans "per-exam variants" by name;
- the opening says growth comes "not by more pages".

The approval should set the new limits in CLAUDE.md:
- each page carries an official notice;
- each has ≥250 words of its own;
- at most 3 pages per release;
- no per-KB pages, ever. **Recommendation:** approve B1 and B2, at 3 new pages per release, starting in the first release after the quiet window. Without them the realistic ceiling is about half the 50k target.
