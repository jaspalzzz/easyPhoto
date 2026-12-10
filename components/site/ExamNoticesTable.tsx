import type { ExamNotice } from "@/lib/portalPresets";

/**
 * One table of an authority's current notices, one row per notice (RRB). The
 * figures the notices share are stated once in the requirement card above;
 * a row carries only what differs, so no fact appears twice on the page.
 */
export function ExamNoticesTable({
  authority,
  intro,
  notices,
}: {
  /** Short name, e.g. "RRB". */
  authority: string;
  intro?: string;
  notices: readonly ExamNotice[];
}) {
  return (
    <section className="space-y-3 border-t border-hairline pt-8">
      <h2 id="exam-notices-heading" className="text-lg font-semibold">
        Which {authority} notice covers your post
      </h2>
      {intro && <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{intro}</p>}
      <table className="w-full max-w-2xl border-collapse break-words text-sm" aria-labelledby="exam-notices-heading">
        <thead>
          <tr className="border-b border-hairline text-left">
            <th scope="col" className="py-2 pr-4 font-semibold text-ink">Notice for</th>
            <th scope="col" className="py-2 pr-4 font-semibold text-ink">Notice</th>
            <th scope="col" className="py-2 font-semibold text-ink">Scan box</th>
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
              </td>
              <td className="py-2">{notice.signatureBox}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
