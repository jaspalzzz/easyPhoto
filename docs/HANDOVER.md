# Handover: where the growth work stands

Last updated 11 Dec 2026. **Start here in a new session**, after `CLAUDE.md`.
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

All December pages now have their tool work done. The Sign Image text (#259)
was approved on 11 Dec.

1. **Ask the owner to approve the driving licence text** (below).
2. **The owner tries the tools on a real phone.**
3. **Next release, about 24 Dec** (section "The release").

### Driving licence text still to approve (#262)

- Sarathi asks for a light background, preferably white.
- Stopped. The download may carry on until you close this page. Press "Compress to size" to get your photo.
- …go back to the original background. Then press "Compress to size".
- The background couldn't be changed, or it took too long. Check your connection and try again, or press "Compress to size" to use the photo as it is.

## The release (about 24 Dec, dev → master)

Production is `c3463cf` (#246, 10 Dec). In dev, not live:

| PR | What |
|---|---|
| #250 | UPSC receipt and Exam Kit face check |
| #251 | PDF compressor output (live through the Exam Kit) |
| #252 | resize-kb: pixels, cm and DPI |
| #254 | Name and date: whole photos, text on the photo, Exam Kit name fix (that bug is live today) |
| #255 | Voter ID: crop and white background. Text approved |
| #256, #257 | /passport-photo/: India form photo tool; blank-gap fix. Text approved |
| #259, #260 | Sign on photo: no grey block, one-step placing, no jump. Text approved 11 Dec |
| #262 | Driving licence: head-and-shoulders crop, white background; crop box opens on screen (also voter ID, passport). Text **not yet approved** |
| #243, #244 | Sign-image upload first; driving-licence laptop tool-first. Left out of #246 |

Before opening it:
- Recheck Google's status page and the quiet window (CLAUDE.md §2). Checked
  11 Dec: spam update ended 9 Dec 04:45 PT; the December core update is listed
  from 24 Nov with no end. If it is still open, only changes Google can't see
  may ship: prove it with the SEO diff against `master`.
- Look at Search Console for #246 (14 days after 10 Dec).
- #243 and #244 were reverted on #246's release branch (`16f08ca`, `8b7dcc1`).
  On the new release branch, **revert those two reverts**, or they won't ship.
- The PR must justify first-load JS: about +3.6 KB gzipped on the NDA page and
  +1.8 KB on resize-kb, against the 2 KB guide.
- Ask the owner's yes.

## Held: do not merge yet

| PR | Branch | Why, and when |
|---|---|---|
| #258 | feat/merge-next | Merge photo and signature. Text approved. After the next release: one tool-first page per release. Contains #241, so close #241 then |
| #241 | feat/merge-auto-result | Superseded by #258 |
| #248 | feat/rrb-post-table | RRB notices table. SEO-visible; text approved, links verified. After the quiet window, its own release |
| #249 | feat/pan-utiitsl-route | PAN UTIITSL sizes, 3 pages. SEO-visible; text approved. Its own release. Conflicts with dev: merge dev in first |
| #253 | feat/resize-kb-page-text | resize-kb text. SEO-visible; text approved. Its own release; that day move `TOOL_UPDATED["resize-kb"]` in `app/sitemap.ts` |
| #219 | fix/privacy-ads-live-claims | Privacy and ads claims. Open |

## December pages

Order from plan §2a. GSC 12 Nov – 9 Dec 2026.

| Page | Impressions | Position | State |
|---|---|---|---|
| RRB, PAN, resize-kb | | | Tool work done; text held in #248, #249, #253 |
| photo-with-name-date, voter-id | | | In dev |
| passport-photo | | | In dev |
| photo-signature-merge | 6,317 (129 clicks) | 7.1 | #258, held |
| sign-image | 11,694 (491 clicks) | 6.4 | In dev |
| driving-licence | 9,467 | 6.4 | In dev |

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
- Nothing in dev has been tried on a real phone.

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
