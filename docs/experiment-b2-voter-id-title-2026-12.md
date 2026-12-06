# Title experiment: `/exam-requirements/voter-id/` (plan, 4 Dec 2026)

This is the first snippet experiment in `docs/traffic-plan-2026-12.md`. It was
written up when the owner asked for the "B1" plan on 4 Dec. B1 was dropped
the same day (see "Why not B1" below), so this experiment, B2, goes first.
The decision was delegated: the owner wants decisions rather than options.

**Status:** planned. Ships no earlier than 14 days after the December 2026
core update finishes (CLAUDE.md §2). As of 4 Dec that update has only been
pre-announced (24 Nov) and has not started.

## The page today (live 4 Dec 2026)

- **Title:** `Voter ID Photo Size & Resizer 2026 — easyPhoto` (unchanged since 25 Jun)
- **H1:** `Voter ID Photo Resizer & Size (ECI Form 6)` (changed 15 Oct, live 22 Oct)
- **Meta:** "Voter ID Form 6 photo: 4.5 × 3.5 cm, colour, white background,
  unsigned. The Voters' Service Portal accepts JPG or JPEG up to 2 MB. Resize
  yours here."
- **Where the title is set:** `EXAM_REQUIREMENTS_TITLE_OVERRIDES["voter-id"]` in
  `app/exam-requirements/[exam]/page.tsx`.

## Evidence (GSC, 28 days to 1 Dec 2026)

- **The page:** 6,971 impressions, 171 clicks, CTR 2.45%, position 7.2.
  Desktop 3,316 impressions at CTR 1.33%; mobile 1,630 at 2.39%.
- **Resize queries go to this page:** 3,812 impressions, 71 clicks, CTR 1.9%,
  position 7.2.
  - "voter photo resize": 817 impressions at 1.5%
  - "voter card photo resize": 634 at 2.1%
  - "voter id photo resizer": 371 at 1.9%
  - "voter id photo resize": 171 at 5.3%
- **Size queries go to the blog post** (`/blog/voter-id-photo-requirements-2026/`,
  534 clicks):
  - "voter id photo size": 502 impressions at 9.6%
  - "voter card photo size": 236 at 13.6%

  The blog gets 11 impressions for resize queries; the exam page gets almost
  none for size queries. The two pages already split the work.
- **The mismatch:** the title leads with "Size", the blog's word. The H1 was
  changed on 15 Oct to lead with "Resizer" for this reason; the title wasn't.

## The change (one variable)

| | Title |
|---|---|
| Now | `Voter ID Photo Size & Resizer 2026 — easyPhoto` (46 characters) |
| Test | `Voter ID Photo Resizer: Form 6 JPG up to 2 MB — easyPhoto` (57 characters) |

- **Leads with the searchers' word and matches the H1.** Most results for
  these queries are resizer tools, so "Resizer" is what a searcher scans for.
- **The only figure is the official one:** JPG/JPEG up to 2 MB, from the
  Voters' Service Portal Form 6 photo field, checked 13 Oct 2026 and already
  stated in the meta and on the page (CLAUDE.md §3). It adds no KB number,
  because ECI publishes none.
- **"2026" is dropped.** The blog keeps the year for the size queries. The
  exam page's searchers want a tool.
- **Everything else stays:** H1, meta, body, JSON-LD (its `name` is the H1,
  not the title), date and lastmod.
  - A title change isn't a content change, so the visible date, `dateModified`
    and lastmod don't move (§2: dates agree with content).
- **Before merge:** the owner's read-aloud pass on the new title (§3).

## Measurement

- **Day 0:** the day the release goes live. Record that day:
  - the 28-day baseline for the page;
  - the same baseline for the resize query group (queries containing
    "resiz");
  - the same baseline for the blog post;
  - the latest Google update's status.
- **Read at day 14, decide at day 28,** on the same 28-day windows before and
  after.
- **Keep** if all three hold:
  - the resize query group's CTR rises ≥ 0.5 points at a position within
    ±0.5 of baseline;
  - page clicks are not down;
  - the blog post's clicks are not down by more than 10%.
- **Revert** if any one happens:
  - page clicks fall ≥ 20% with position steady;
  - the blog starts losing its size queries to the exam page (cannibalisation).
- **Confounders to note in the log:**
  - **Electoral roll revisions move voter-ID demand.** Read CTR at matched
    position, not raw clicks.
  - **The December core update's after-effects.** That is why the 14 days
    after it ends stay empty.
- **Rollback:** restore the one line in `EXAM_REQUIREMENTS_TITLE_OVERRIDES`.
  Nothing else depends on it.

## Release

- One page, one variable, its own release. Nothing else SEO-visible ships in
  that release, so a change in Search Console can be tied to it.
- **The PR must show:**
  - the SEO diff: only `/exam-requirements/voter-id/` changes, in `<title>`,
    `og:title` and `twitter:title` (all three come from the same value in
    `lib/seo.ts`);
  - the spam-policy checklist;
  - the Google update status.
- **Weekly log:** a row with the day-0 baseline and the GSC check dates.

## History (so the test isn't repeated blind)

- **25 Jun 2026:** today's title shipped as a single-page test of matching
  resize intent.
- **13 Oct 2026:** a follow-up title test was dropped in the October wrap-up
  (owner). That was a capacity decision under the 31 Oct deadline, not a
  verdict on the idea. The owner's 4 Dec request ("focus on the traffic,
  visitors and SEO") reopens it.
- **15 Oct 2026:** the H1 moved to "Resizer" first. It went live 22 Oct, and
  the release watch has the page holding position (6.4 → 6.6) while demand
  fell. The title is the remaining piece.

## Why not B1 (`/blog/pan-card-photo-size/`)

- **Impressions collapsed:** from 5,603 a week (19 Oct) to about 400
  (16–29 Nov), 0–3 clicks a week. Over the same weeks
  `/exam-requirements/pan/` grew from 2,068 to 3,757 a week. Google moved PAN
  photo-size searches to the exam page.
- **Too little to measure:** at about 400 impressions a week, a CTR test needs
  months to read.
- **It would undo the consolidation:** a sharper blog title could pull Google
  back to splitting PAN between two pages.
- **Not the exam page instead:** its title already matches its top query
  ("pan card photo and signature size") word for word, and its position is
  drifting (4.5 → 8.6), so a CTR read there would mostly measure position.
