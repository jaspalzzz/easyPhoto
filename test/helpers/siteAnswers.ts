import { vi } from "vitest";

type PageFetch = (url: string, init?: RequestInit) => Promise<Response>;

/** The site is there: useGoOn asks for the next page before it leaves with a file. */
export function siteAnswers() {
  const fetchPage = vi.fn<PageFetch>(async () => new Response(null));
  vi.stubGlobal("fetch", fetchPage);
  return fetchPage;
}

/** The connection is gone. */
export function siteGone() {
  const fetchPage = vi.fn<PageFetch>(async () => {
    throw new TypeError("Failed to fetch");
  });
  vi.stubGlobal("fetch", fetchPage);
  return fetchPage;
}
