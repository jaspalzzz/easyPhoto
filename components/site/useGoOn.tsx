"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ConnectionNote } from "@/components/site/ConnectionNote";
import { isConnectionError } from "@/lib/loadError";

/** A line that needs longer than this for one short answer won't bring a whole page either. */
const ANSWER_LIMIT_MS = 10_000;

/**
 * Whether the site answers for this page. Any answer counts, also a refusal. Not
 * navigator.onLine: that stays true on a phone whose signal has gone.
 */
async function answers(path: string): Promise<boolean> {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), ANSWER_LIMIT_MS);
  try {
    await fetch(path.split("#")[0], { method: "HEAD", cache: "no-store", signal: limit.signal });
    return true;
  } catch (err) {
    console.warn("[go-on] the next page can't be reached", err);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Takes the visitor to another page with a file that lives only in memory. When the router
 * can't fetch the next page it loads it as a new document instead: with the connection gone
 * that was the browser's own error page, and the file was lost (30 Dec 2026). So the page is
 * asked for first, and without an answer the visitor stays, with the file and `note`. That
 * can take seconds on a weak line, so `note` also says that the page is on its way; `failed`
 * leaves that out, for a tool that shows it in its own way.
 *
 * `carried`: what the file is made from. When it changes, a page still asked for or missed
 * is forgotten, so "Try again" never takes an earlier file along.
 */
export function useGoOn(carried?: unknown) {
  const router = useRouter();
  /** Tries again, once the page couldn't be reached. */
  const [again, setAgain] = React.useState<(() => void) | null>(null);
  const [going, setGoing] = React.useState(false);
  /** One more for each failure, so the same words are read out and shown again. */
  const [failures, setFailures] = React.useState(0);
  // A later press ends the one before it.
  const latest = React.useRef(0);
  const stay = React.useCallback(() => {
    latest.current += 1;
    setGoing(false);
    setAgain(null);
  }, []);
  // Also when the visitor leaves by another way meanwhile.
  React.useEffect(() => stay, [carried, stay]);

  /**
   * `handOver` keeps the file for the next page, right before leaving. It returns false to
   * stay after all, when the file has changed meanwhile. Answers whether the visitor is
   * on the way: `going` stays true until the next page takes this one's place.
   */
  const goOn = React.useCallback(
    async (path: string, handOver: () => void | false | Promise<void | false>): Promise<boolean> => {
      const now = ++latest.current;
      const missed = () => {
        if (latest.current !== now) return;
        setAgain(() => () => void goOn(path, handOver));
        setFailures((n) => n + 1);
      };
      let left = false;
      setGoing(true);
      try {
        const reached = await answers(path);
        if (latest.current !== now) return false;
        if (!reached) {
          missed();
          return false;
        }
        left = (await handOver()) !== false && latest.current === now;
        if (left) router.push(path);
        return left;
      } catch (err) {
        // What makes the file can be loaded on first use too.
        if (!isConnectionError(err)) throw err;
        missed();
        return false;
      } finally {
        if (!left && latest.current === now) setGoing(false);
      }
    },
    [router],
  );

  const failed = again && <ConnectionNote key={failures} busy={going} onAgain={again} />;
  const note = failed || (going && <p role="status" className="text-sm">Opening the next page…</p>);
  return { goOn, going, stay, failed, note };
}
