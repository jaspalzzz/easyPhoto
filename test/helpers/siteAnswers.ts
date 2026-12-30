import { vi } from "vitest";

/** The site is there: useGoOn asks for the next page before it leaves with a file. */
export function siteAnswers() {
  const fetchPage = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null));
  vi.stubGlobal("fetch", fetchPage);
  return fetchPage;
}

/** The connection is gone. */
export function siteGone() {
  const fetchPage = vi.fn(async (_url: string, _init?: RequestInit): Promise<Response> => {
    throw new TypeError("Failed to fetch");
  });
  vi.stubGlobal("fetch", fetchPage);
  return fetchPage;
}
