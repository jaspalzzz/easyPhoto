# Snippet experiment: `/tools/resize-kb/` title and description (plan, 16 Dec 2026)

> **Changed 19 Dec 2026 (owner: "one task must go in the one shot").** The new
> title ships together with the page text (#253), the "Choose photos" button and
> the crop text on 4 January 2027, not 14 days later. We give up knowing which
> one moved the clicks; read the page as a whole against its baseline. The
> "no earlier than 14 days after #253" conditions below no longer apply.

Owner, 16 Dec: "Lead with resize-kb", then "Draft it". This is the second
resize-kb change after the quiet window. The first is #253, the page text.
One change per page per release, so this one ships **no earlier than 14 days
after #253 is live**, in a release with nothing else SEO-visible.

**Status:** drafted, held. Before merge it needs:
- #253 live for 14 days, with its own 14-day read logged;
- ~~the owner's read-aloud of the new title and description (CLAUDE.md §3)~~
  done 16 Dec 2026: "Approve as written" (commit with the final wording,
  after the MakeAdsenseTool fix);
- #219 (privacy policy and site-wide claims) released first, in its own
  release, at least 14 days before this one, so the two don't share a CTR
  window;
- a recheck of status.search.google.com on release day.

## The page today (live 16 Dec 2026)

- **Title:** `Photo Resizer in KB — Resize Image to 20, 50, 100 KB — easyPhoto`
  (67 characters with the suffix).
- **Meta:** "Resize a photo or image in KB online: type 20, 50, 100 or 200 KB and
  download a JPG just under that limit. Works on your phone; nothing is
  uploaded."
- **Where it is set:** `metadata` in `app/tools/resize-kb/page.tsx`. `<title>`,
  `og:title` and `twitter:title` all come from it through `lib/seo.ts`.

## Evidence (GSC, 1–14 Dec 2026)

- **The page:** 1,855 clicks, 149,059 impressions, position about 7.
  - Mobile: 98,907 impressions at 1.47% CTR, position 6.6.
  - Desktop: 47,498 at 0.76%, position 7.5.
- **Impressions rose about 18 times** in two weeks, to about 18,300 a day
  (8–14 Dec). Most of the new demand is generic, not exam-related.
- **The search terms split by wording** (16 Nov – 14 Dec):

  | Query | Impressions | CTR | Position |
  |---|---|---|---|
  | photo resizer in kb | 29,488 | 1.45% | 6.6 |
  | image resizer in kb | 26,301 | 0.94% | 7.4 |
  | resize image in kb | 23,415 | 0.74% | 7.2 |
  | photo resizer | 10,510 | 3.15% | 6.3 |
  | photo resize in kb | 6,411 | 0.98% | 6.6 |
  | image resizer | 2,643 | 2.80% | 7.4 |

  "image resizer in kb" and "resize image in kb" bring about 50k impressions
  at under 1% CTR. Our title never says "image resizer".
- **The results page** (google.co.in, "photo resizer in kb", 16 Dec,
  personalised, us at #8):
  - Simple Image Resizer: "Resize Image to KB or MB online for free".
  - Pi7: "Reduce Image Size In KB".
  - Convert Town: "Photo and Image Resizer in KB, Pixels and DPI". It is the
    result the AI Overview quotes, for pixels, cm and DPI.
  - imageresizer.com: "Image Resizer | Easily Resize Images Online for FREE".
  - The top results name "image". Convert Town's snippet names the pixel,
    cm and DPI settings our tool has had since #252 (live 12 Dec). Our
    snippet doesn't mention them.

## The change (one variable: the snippet)

> **Title changed 24 Dec 2026 (owner: "Change the title").** It was
> `Image & Photo Resizer in KB — 20, 50, 100 KB`, written for the "in kb"
> searches. On 18–21 Dec every "kb" search together brought the page 9 clicks a
> day; "photo" searches without "kb" brought 97 and "image" ones 123 (GSC,
> grouped by wording). The description is unchanged.

| | Title | Characters with suffix |
|---|---|---|
| Now | `Photo Resizer in KB — Resize Image to 20, 50, 100 KB` | 67 |
| Test | `Photo & Image Resizer — Set KB, Pixels or CM` | 56 |

| | Description | Characters |
|---|---|---|
| Now | Resize a photo or image in KB online: type 20, 50, 100 or 200 KB and download a JPG just under that limit. Works on your phone; nothing is uploaded. | 147 |
| Test | Resize a photo or image to 20, 50, 100 or 200 KB for a form. Set pixels, cm or DPI, or resize many at once. Works on your phone; your files are never uploaded. | 159 |

- **"Photo" leads.** On 18–21 Dec "photo" searches had over three times the
  impressions of "image" ones, and it matches the H1.
- **"KB" stays in the title,** and the H1 keeps "Photo Resizer in KB" word for
  word, the Bing term the old test was named for.
- **"Pixels or CM" is what the tool sets** (`sizeOptions`). Google suggests
  "photo resizer in cm" and "image resizer cm", but few such searches reach the
  page yet.
- **It fits in 60 characters,** so phones don't cut it off.
- **The KB figures move out of the title.** The description and H2 keep them.
- **The description names only what the tool on the page does:**
  - pixels, cm and DPI (`sizeOptions`, #252, live 12 Dec);
  - many photos at once (`bulk`, #221, live 8 Dec);
  - in the browser, files never uploaded. "Nothing is uploaded" was dropped
    (MakeAdsenseTool, 16 Dec): the page sends analytics and ad requests, so
    only the files stay on the device. PR #219 uses the same wording site-wide.

  `test/answerSnippets.test.ts` ties the wording to those two props.
- **"for a form"** states the site's job (§1a, 4a) without naming an exam.
- **No new figure** from any official source. No "free", no "best", no year.
- **H1, body, JSON-LD, visible date and lastmod stay as they are.** A snippet
  change isn't a content change, so `TOOL_UPDATED["resize-kb"]` doesn't move
  (§2: dates agree with content).

## Measurement

- **Day 0** is the day the release goes live. Record that day:
  - the page's 28-day baseline: clicks, impressions, CTR, position, mobile and
    desktop;
  - the query groups: "image" + "kb", "photo" + "kb", and "resiz" without
    "kb";
  - the latest Google update's status.
- **Read at day 14, decide at day 28,** on the same 28-day windows before and
  after.
- **Keep** if all of these hold:
  - the "image" + "kb" group's CTR rises ≥ 0.4 points at a position within
    ±0.5 of baseline;
  - the "photo" + "kb" group's CTR is not down by more than 0.2 points at a
    matched position;
  - page clicks are not down.
- **Revert** if either happens:
  - page clicks fall ≥ 20% with position steady;
  - the "photo" + "kb" group's CTR falls ≥ 0.4 points at a matched position.
- **Confounders to note in the log:**
  - **Demand is new and may be seasonal.** Read CTR at matched position, not
    raw clicks.
  - **Google may rewrite the title.** If it does, record what it shows
    (signed out, google.co.in, phone and laptop) at day 7.
  - Any core or spam update inside the window. That one goes to the owner.
- **Rollback:** restore the two lines in `metadata` (one revert). Nothing
  else depends on them.

## Release

- **One page, one variable, its own release.** Not in the same release as
  #253, the Voter ID title test (B2) or any other SEO-visible change.
- **The PR shows:**
  - the SEO diff: only `/tools/resize-kb/`, in `<title>`, description and
    their og/twitter copies;
  - the spam-policy checklist;
  - the Google update status.
- **Weekly log:** a row with the day-0 baseline and the GSC check dates.
