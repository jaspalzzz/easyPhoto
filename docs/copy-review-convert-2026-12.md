# Bulk convert on /convert/: wording for the owner's read-aloud (CLAUDE.md §3)

The drop box on /convert/ keeps its exact wording ("Select images, or drop them here" · "Upload multiple JPG, PNG, WebP, or iPhone HEIC photos to convert."). After files are picked, the page opens the same bulk view as /tools/resize-kb/, whose wording is in `docs/bulk-copy-review-2026-12.md`, with **Save as** shown first.

New sentences in this change (shown only after a file pick, so not in the HTML Google reads):

| Where | Text |
|---|---|
| Under SAVE AS, when a PNG or WebP is in the batch and JPG is chosen | JPG files can't be see-through, so any see-through areas turn white. Pick PNG or WebP to keep them. |
| The same, when One PDF is chosen | PDF pages can't be see-through, so any see-through areas turn white. Pick PNG or WebP to keep them. |
| While the bulk view loads | Opening 4 images… |
| SAVE AS option, in a browser that can't save WebP (Safari), greyed out | WebP files (this browser can't save WebP) |

On /convert/ the QUICK SETTING list shows only the General choices; the exam choices stay on /tools/resize-kb/.

Removed from the old converter: the "Conversion Queue" list, the Quality slider (quality is now fixed at 92 %, the old default), the "Naming Template" box (Number them stays), the single-file "Resize to KB / Crop image" links, and the old JPG warning ("JPG has no transparency — transparent areas … are filled with white"), which the line above replaces.
