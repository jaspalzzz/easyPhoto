"use client";

import * as React from "react";
import type { SearchResult } from "@/lib/toolSearch";

type Search = (query: string, limit: number) => SearchResult;

const NOTHING: SearchResult = { results: [], total: 0 };

// One index for every search box on the page.
let ready: Search | null = null;

async function loadSearch(): Promise<Search> {
  if (!ready) {
    const { buildSearchIndex, searchTools } = await import("@/lib/toolSearch");
    const index = buildSearchIndex();
    ready = (query, limit) => searchTools(index, query, limit);
  }
  return ready;
}

/**
 * Site search for the header and home page. The index is built from every exam
 * and country rule (about 50 KB), so it is fetched when a visitor opens a search
 * box, not with every page.
 *
 * `loaded` is false until then: no matches doesn't yet mean nothing matches.
 * After a failed load it tries again on the next key press.
 */
export function useToolSearch(active: boolean, query: string, limit: number) {
  const [search, setSearch] = React.useState<Search | null>(() => ready);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    if (!active || search) return;
    let stale = false;
    loadSearch().then(
      (loaded) => {
        if (stale) return;
        setSearch(() => loaded);
        setFailed(false);
      },
      (err) => {
        console.warn("[search] could not load the tool list", err);
        if (!stale) setFailed(true);
      },
    );
    return () => { stale = true; };
  }, [active, search, query]);

  const found = React.useMemo(() => (search ? search(query, limit) : NOTHING), [search, query, limit]);
  return { ...found, loaded: search !== null, failed: failed && !search };
}

/** Sent to the Exam Kit when the exam picked is the one its address names already. */
export const SAME_EXAM = "ep-same-exam";

/** Whether a picked result is that exam: opening the same address would change nothing. */
export function pickedSameExam(path: string): boolean {
  if (!path.includes("?exam=") || path !== window.location.pathname + window.location.search) return false;
  window.dispatchEvent(new Event(SAME_EXAM));
  return true;
}

/** Shown in place of results when the list couldn't be fetched. */
export const SEARCH_FAILED = "Search couldn't load. Check your connection and try again.";
