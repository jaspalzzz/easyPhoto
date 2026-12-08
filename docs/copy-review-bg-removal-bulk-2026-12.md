# Bulk background removal on /tools/background-removal/: wording for the owner's read-aloud (CLAUDE.md §3)

Picking two or more photos on /tools/background-removal/ (or tapping **Add more photos** after one) opens the same bulk view as /tools/resize-kb/. Its wording is in `docs/bulk-copy-review-2026-12.md`. Here it starts on **PNG files** (transparent) and shows only the General quick settings. Nothing below is in the HTML Google reads.

New sentences:

| Where | Text |
|---|---|
| Under the file count, before the first run | Each photo takes a few seconds. The first one also downloads the cut-out software. |
| A photo whose cut-out failed | Couldn't remove the background from this photo in time. Run it again, or use a photo where the subject stands out from what's behind it. |
| One PDF, every cut-out failed | Couldn't remove the background from any of these photos. Run it again, or use photos where the subject stands out from what's behind it. |
| One PDF, some cut-outs failed (under the download button) | Left out because the background couldn't be removed: *file names* |
| The cut-out software can't start, or three cut-outs fail in a row (the run stops) | Background removal isn't working in this browser right now. Check your connection, reload the page and try again. |
| Same, when photos were left | … *N* photos weren't processed. (or "1 photo wasn't processed.") |
| Save as JPG or One PDF (shown every time here, since a cut-out is see-through) | JPG files can't be see-through, so any see-through areas turn white. Pick PNG or WebP to keep them. (existing sentence; "PDF pages" for a PDF) |
| On a phone with more than 20 photos (existing sentence, lower threshold here) | That's a lot of photos for a phone. A computer is faster. Keep this tab open until it finishes. |

Photos larger than 2000 px on the long side are scaled to 2000 px before the cut-out, so weak laptops and phones don't run out of memory. That photo's row then says:

| Where | Text |
|---|---|
| A photo scaled down before the cut-out | Made smaller from *6000×4000*px to 2000px on the long side before removing the background. |

For online sellers, the existing quick setting **Square 1000 × 1000, white edges (JPG)** gives each product on pure white, centred in a square.
