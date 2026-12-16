# Handover: where the growth work stands

Last updated 15 Dec 2026. **Start here in a new session**, after `CLAUDE.md`.
Then check the live state (PRs, Google status) before acting: this file is a
snapshot.

## Goal and standing instructions

- 500,000 Google clicks a month by December 2027; pages ranking 6–8 move to
  2–4. Plan: `docs/plan-500k-2027.md`. Log: `docs/weekly-log.md`.
- Owner, 10 Dec 2026: finish the December work before January's. Stick to SEO
  and ranking (target positions 3–4).
- Owner wants decisions, not options; plain, short English. Copy is
  English-only. Nothing is merged or released without the owner's yes in chat.
- The owner reads every new user-facing text before it ships.

## Next step

Production is **`baa514b` (#279, 15 Dec 18:38 IST)**: passport photo UI polish (#277: proportionate Before/After frames, scanning overlay while processing, full-width single-step Continue editing card) and seasonal Christmas header polish (#278: Santa cap on `LogoMark` + subtle dark-header snowfall, auto-active 15–26 Dec). Earlier the same day, #275 (`f819e96`) and #272 (`ea532d6`). Before that, #264 (12 Dec). All in `docs/weekly-log.md`.

1. **Cloudflare India slowdown (15 Dec, from 15:30 IST):** Cloudflare listed
   its Delhi, Mumbai, Bangalore, Chennai and Hyderabad data centres as under
   maintenance, and easyphoto.in was served from Paris (by 18:38 IST it had
   moved closer to Singapore, `colo=SIN`). Not caused by a release. Check
   `curl -s https://easyphoto.in/cdn-cgi/trace | grep colo` and
   cloudflarestatus.com; if it lasts, look at it in GSC/ads for 15–16 Dec.
2. **Search Console checks:** #246 on 24 Dec, #264 on 26 Dec, #272 on 29 Dec.
   With #264, sign-image and driving-licence went tool-first; compare them
   with #246's figures.
3. **#258 (merge photo and signature) can go into dev now.** Ask the owner's
   yes; then close #241, which it contains.
4. **UPSC page with live ads:** the resizer moves up 126 px about 2.5 s after
   load, before any tap (CLS 0.03–0.055). Looks like an ad slot above it
   changing height. Not caused by a release.
5. Phone anchor ad: earnings review due about 16 Dec (weekly log, 8 Dec).
6. **India photo flow vs the US maker.** India stays on /passport-photo/
   with the KB resizer (a form photo for job, exam and bank forms); other
   countries open their maker page. The owner asked why they differ
   (15 Dec). The India tool now has the print preview; step-by-step progress
   like the makers' is still open if the owner wants it.

## The next release (dev → master)

Default two weeks after #264: about 26 Dec, on the owner's word. Nothing
tool-side is queued yet beyond #258. Before opening it:
- Recheck Google's status page and the quiet window (CLAUDE.md §2). Checked
  15 Dec: spam update 8–9 Dec, ended; December core update listed from
  24 Nov 15:02 UTC with no end. If the window is open, only changes Google can't see
  may ship: prove it with the SEO diff against `master`.
- Look at Search Console for the previous release (14 days after it).
- Ask the owner's yes.

## Held: do not merge yet

| PR | Branch | Why, and when |
|---|---|---|
| #258 | feat/merge-next | Merge photo and signature. Text approved. Unblocked by #264: merge into dev on the owner's yes, then close #241 |
| #241 | feat/merge-auto-result | Superseded by #258 |
| #248 | feat/rrb-post-table | RRB notices table. SEO-visible; text approved, links verified. After #253, its own release (RRB demand is low until the next notice) |
| #249 | feat/pan-utiitsl-route | PAN UTIITSL sizes, 3 pages. SEO-visible; text approved. Its own release. Conflicts with dev: merge dev in first |
| #253 | feat/resize-kb-page-text | resize-kb text. SEO-visible; text approved. **First SEO-visible release after the quiet window** (owner, 16 Dec), its own release; that day move `TOOL_UPDATED["resize-kb"]` in `app/sitemap.ts` |
| #282 | seo/resize-kb-title | resize-kb title and description experiment. SEO-visible; needs the owner's read-aloud. Earliest: #253 live 14 days and #219 shipped 14 days before, after the quiet window. Plan: `docs/experiment-resize-kb-title-2026-12.md` |
| #219 | fix/privacy-ads-live-claims | Privacy policy and ad claims (live ads since 2 Dec). Needs the owner's read-aloud; AdSense misrepresentation risk while open |

## December pages

Order from plan §2a. GSC 12 Nov – 9 Dec 2026.

| Page | Impressions | Position | State |
|---|---|---|---|
| RRB, PAN, resize-kb | | | Tool work done; text held in #248, #249, #253 |
| photo-with-name-date, voter-id | | | Live 12 Dec (#264) |
| passport-photo | | | Live 12 Dec (#264) |
| photo-signature-merge | 6,317 (129 clicks) | 7.1 | #258, held |
| sign-image | 11,694 (491 clicks) | 6.4 | Live 12 Dec (#264) |
| driving-licence | 9,467 | 6.4 | Live 12 Dec (#264) |

## How each change is made

1. Branch from `origin/dev`. Compare with the sites above us, run our own
   tool with generated files or `e2e/fixtures/face-photo.jpg`, and fix the
   biggest gap. Never use the owner's personal documents.
2. Tests that fail on the old code.
3. Gate (CLAUDE.md §6):
   - `npx tsc --noEmit`
   - `npx vitest run --testTimeout=60000`
   - `npm run lint 2>&1 | grep -cE "[0-9]+:[0-9]+ +Warning"` → 30, no errors
   - `npm run build`, then `npm run quality` → 7/7
   - SEO diff: copy `out`, build `origin/dev`, then
     `python3 scripts/release/seodiff.py <dev out> <new out>` → 0 pages
   - Real browser at 360, 390, 1100–1366 px: layout shift 0, Save and the next
     step on screen, ads 48 px from controls.
     `NEXT_PUBLIC_ADSENSE_PREVIEW=true npm run build` draws ad placeholders;
     never deploy that build.
4. `make-adsense-tool` agent, review only. Fix every BLOCKER and MAJOR.
5. PR into dev: gate results, SEO diff, verdict, the 9-point spam checklist,
   the new text for the owner, rollback. Ask to merge. Check the Cloudflare
   preview after.

Useful to know:
- Playwright's own browser isn't installed. Use
  `chromium.launch({ channel: "chrome" })`, or for e2e a temporary config that
  adds `channel: "chrome"`. The e2e dev server edits `tsconfig.json`; undo it.
- Local preview: "smoke" in `.claude/launch.json` serves `out` on port 4321.
- No force-push: add a follow-up commit.
- Search Console: `~/.claude/skills/blog-google/.venv/bin/python
  ~/.claude/skills/blog-google/scripts/gsc_query.py query --property
  sc-domain:easyphoto.in --start-date … --end-date … --dimensions query,page
  --limit 10000 --json`
- macOS has no `timeout`; in zsh quote `"origin/${b}:path"`.
- Leave other checkouts alone (`EasyPhoto-seo`, `EasyPhoto-traffic`,
  `EasyPhoto-privacyfix`): they belong to other work.
- The Mac's disk is tight (1.8 GB free on 15 Dec before a clean-up). In a new
  worktree, link `node_modules` from the main checkout instead of `npm ci`
  when `package-lock.json` matches.
- Ad gaps and layout shift with ads: build with
  `NEXT_PUBLIC_ADSENSE_PREVIEW=true` and measure with Playwright on the
  installed Chrome (6× CPU and slow 4G through CDP for the phone run).

## Open questions for the owner

- **January's "upgrade hidden pages" premise is wrong.** All 100 paths in
  `lib/deindexed.ts` also 301 in `public/_redirects` (commits `69c1381`,
  `d221cfa`), among them /tools/pdf-compress/, jpg-to-pdf, resize-dimensions
  and the CTET, CUET, SBI and NTA exam pages. CLAUDE.md §1 says a redirected URL is
  never revived, but §1a names pdf-compress as approved. The owner decides.
  /exam-requirements/jee-main/ and /neet/ never existed, so JEE Main could be
  a new page under §1a. Search Console shows almost no demand for these exams
  (ctet 297 impressions in 90 days, others 0–3), as expected with no pages.
- Have the two Shorts a week started?
- Phone anchor ad: review earnings about 16 Dec (weekly log, 8 Dec).

## Known follow-ups

- merge page FAQ still sends people to Compress to KB for a limit #258 handles
  (SEO-visible).
- sign-image: a photo of a blank, creased sheet can be taken for a signature;
  "Use my last signature" drops the faint-ink warning.
- Occasional React hydration error #418; some stale e2e specs.
- HEIC photos decode slowly.
- After "Make background white", the line "Then press …" stays once pressed.
- At 360 x 640 an anchor ad could cover "Use this crop".
- "Prepare the signature next" leaves the driving licence page for the Exam
  Kit, though the page has its own signature tab.
- US passport tool: background-replacement warning. Receipt footer says
  "current portal instructions" where no portal was chosen.
- The voter ID resizer can grow a file (722 KB became 1.15 MB, under the 2 MB
  cap).
- /passport-photo/ and /visa-photo/: the hero before/after picture
  (sample8_*.webp, "Your selfie / Prepared") has no visible "Example" label
  (CLAUDE.md §3, static demos). More visible since #273 keeps it beside the
  tool. Adding the label is SEO-visible: after the quiet window.
- One photoEdit unit test failed once under heavy load (a Chrome test running
  alongside the full suite, 15 Dec); passes alone and on rerun. Watch it.
- /passport-photo/ at 390 px: the before/after example slider is 32 px from
  the `passport-hero` ad (rule: 48 px). Live today, not caused by #271.
- Safari and Firefox don't report Data Saver, so iPhones on mobile data get
  the automatic 100 MB background download on the India photo (#271).
- The owner tested on an iPhone before #264 (found the Exam Kit step bug,
  fixed in #268). Try new work on a real phone before each release.

## RRB 2026 notices (read for #248)

All four give the same signature file rules: JPG/JPEG, 30–49 KB, at least
140 × 60 px, scan ≥ 100 DPI. Box 35 × 20 mm, except Station Master (CEN
08/2026 §16.6): 50 × 20 mm. The photo is captured live, not uploaded.
RRB's firewall refuses automated downloads, so the owner downloads the PDFs.

| CEN | Post | Notice | Official PDF, after https://rrb.indianrailways.gov.in |
|---|---|---|---|
| 06/2026 | NTPC Graduate | 7 Oct 2026 | /-/image/1791375679144CEN_06_2026_NTPC_G.pdf/examsDocuments |
| 07/2026 | NTPC Under Graduate | 14 Oct 2026 | /-/image/1791999622770Final_CEN_07-2026_14.10.2026_English.pdf/examsDocuments |
| 08/2026 | Station Master | 26 Oct, corrigendum 27 Oct 2026 | /-/image/1793016771817CEN_08_2026_StationMaster.pdf/examsDocuments ; /-/image/1793076767666Corrigendum_No_1_CEN_08_2026.pdf/examsDocuments |
| 09/2026 | Isolated Categories | 5 Nov, corrigendum 9 Nov 2026 | /-/image/1793953984257Detailed_CEN_09-2026_English_Version.pdf/examsDocuments |
