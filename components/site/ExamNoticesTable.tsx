import type { ExamNotice } from "@/lib/portalPresets";
import { formatIsoDate } from "@/lib/specRegistry";

/**
 * One table of an authority's current notices, one row per post (RRB). The
 * figures the notices share are stated once in the requirement card above;
 * a row carries only what differs, so no fact appears twice on the page.
 */
export function ExamNoticesTable({
  authority,
  notices,
}: {
  /** Short name, e.g. "RRB". */
  authority: string;
  notices: readonly ExamNotice[];
}) {
  return (
    <section className="space-y-3 border-t border-hairline pt-8" aria-labelledby="exam-notices-heading">
      <h2 id="exam-notices-heading" className="text-lg font-semibold">
        Which {authority} notice covers your post
      </h2>
      <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
        Each of these notices sets the signature file rules shown above. Only the box you
        sign in differs.
      </p>
      <div className="max-w-2xl overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-hairline text-left">
              <th scope="col" className="py-2 pr-4 font-semibold text-ink">Post</th>
              <th scope="col" className="py-2 pr-4 font-semibold text-ink">Notice</th>
              <th scope="col" className="py-2 pr-4 font-semibold text-ink">Signature box</th>
              <th scope="col" className="py-2 font-semibold text-ink">Checked</th>
            </tr>
          </thead>
          <tbody className="text-ink-soft">
            {notices.map((notice) => (
              <tr key={notice.number} className="border-b border-hairline align-top">
                <th scope="row" className="py-2 pr-4 text-left font-medium text-ink">
                  {notice.post}
                </th>
                <td className="py-2 pr-4">
                  <a
                    href={notice.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-brand hover:underline"
                  >
                    {notice.number}
                  </a>
                  <span className="block text-xs text-muted-foreground">
                    {formatIsoDate(notice.published)}
                  </span>
                </td>
                <td className="whitespace-nowrap py-2 pr-4">{notice.signatureBox}</td>
                <td className="whitespace-nowrap py-2">{formatIsoDate(notice.checkedOn)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
