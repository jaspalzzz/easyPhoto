"use client";

import * as React from "react";
import Link from "next/link";
import { History, ArrowRight } from "lucide-react";
import { clearRecentTools, getRecentTools } from "@/lib/recentTools";
import type { RecentEntry } from "@/lib/recentToolLinks";

/**
 * "Pick up where you left off" — device-local recents (no account, no server;
 * see lib/recentTools.ts). Empty and without height on a first visit, so the
 * homepage stays untouched for new users; returners get one-tap access to their
 * exam. The row's place is kept before it is drawn (RECENT_TOOLS_SCRIPT).
 */
export function RecentTools() {
  const [entries, setEntries] = React.useState<RecentEntry[]>([]);

  const row = React.useRef<HTMLDivElement>(null);

  // Arriving by a link inside the site doesn't run the script.
  React.useLayoutEffect(() => {
    if (row.current && getRecentTools().length) row.current.dataset.kept = "";
  }, []);

  React.useEffect(() => {
    const names = getRecentTools();
    if (!names.length) return;
    let gone = false;
    // The names need every exam rule, so only a returning visitor fetches them.
    import("@/lib/recentToolLinks").then(
      ({ recentToolLinks }) => {
        const links = recentToolLinks(names);
        if (!links.length) clearRecentTools();
        if (!gone) setEntries(links);
      },
      (err) => console.warn("[recent-tools] could not load the links", err),
    );
    return () => { gone = true; };
  }, []);

  if (!entries.length) return <div ref={row} className="rf-recent" suppressHydrationWarning />;

  return (
    <div ref={row} className="ep-fade-in rf-recent" suppressHydrationWarning>
      <div className="container rf-recent-row">
        <span className="rf-recent-label">
          <History className="rf-ic" aria-hidden="true" />
          Pick up where you left off
        </span>
        <div className="rf-recent-list">
          {entries.map((e) => (
            <Link key={e.href} href={e.href}>
              {e.label}
              <ArrowRight className="rf-ic rf-arrow" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
