"use client";

import * as React from "react";
import Link from "next/link";
import { History, ArrowRight } from "lucide-react";
import { getRecentTools } from "@/lib/recentTools";
import { getTool } from "@/lib/toolsCatalog";
import { PORTAL_PRESETS } from "@/lib/portalPresets";
import { examPagePath, EXAM_KIT_PATH } from "@/lib/specRegistry";

interface RecentEntry {
  href: string;
  label: string;
}

/** Resolve a recorded tool name to a link + label, or null if unknown. */
function resolve(name: string): RecentEntry | null {
  // Exam form-resizers record as "form-resizer-<portal>" — the highest-value
  // return destination (the user's OWN exam).
  if (name.startsWith("form-resizer-")) {
    const id = name.slice("form-resizer-".length);
    const spec = PORTAL_PRESETS[id];
    if (!spec) return null;
    // The exam page embeds the same resizer; /tools/form-resizer/ is a
    // retired, host-redirected route (several to the generic hub).
    // An exam whose page was retired or hidden is still in the Exam Kit.
    const examPage = examPagePath(id);
    return examPage
      ? { href: `${examPage}#resizer`, label: `${spec.name.split(" (")[0]} resizer` }
      : { href: EXAM_KIT_PATH, label: "Exam Application Kit" };
  }
  const tool = getTool(name);
  // Retired tools (ready: false) only survive as redirects; don't send a
  // returning user back into their stale in-app page.
  if (!tool || !tool.ready) return null;
  return { href: `/tools/${tool.slug}/`, label: tool.title };
}

/**
 * "Pick up where you left off" — device-local recents (no account, no server;
 * see lib/recentTools.ts). Renders nothing on a first visit, so the homepage
 * stays untouched for new users; returners get one-tap access to their exam.
 */
export function RecentTools() {
  const [entries, setEntries] = React.useState<RecentEntry[]>([]);

  React.useEffect(() => {
    const resolved = getRecentTools()
      .map(resolve)
      .filter((e): e is RecentEntry => e !== null)
      // Two exams without a page both resolve to the Exam Kit: show it once.
      .filter((e, i, all) => all.findIndex((o) => o.href === e.href) === i)
      .slice(0, 3);
    setEntries(resolved);
  }, []);

  if (!entries.length) return null;

  return (
    <div className="ep-fade-in rf-recent">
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
