"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import { Search, X, Landmark, Gift } from "lucide-react";
import { SITE_COUNTS } from "@/components/site/siteCounts";
import { findExams } from "@/lib/examSearch";

/**
 * Shared exam-search state. The search box lives in the hero (ExamSearchControls)
 * but filters the picker rendered inside ExamPackageTool further down the page —
 * so both read/write one piece of state through this context (mirrors the blog's
 * single-owner search → grid pattern, just split across two on-page regions).
 */
interface ExamSearchCtx {
  query: string;
  setQuery: (q: string) => void;
  /** Set by the picker, so the first match can be shown and opened right under the search box. */
  picker: React.RefObject<ExamPicker | null>;
}
interface ExamPicker {
  exams: { id: string; name: string }[];
  open: (id: string) => void;
  /** Back to the list of exams, from another step. */
  showList: () => void;
}
const Ctx = React.createContext<ExamSearchCtx>({ query: "", setQuery: () => {}, picker: { current: null } });

export const useExamSearch = () => React.useContext(Ctx);

export function ExamSearchProvider({ children }: { children: React.ReactNode }) {
  const [query, setQuery] = React.useState("");
  const picker = React.useRef<ExamPicker | null>(null);
  return <Ctx.Provider value={{ query, setQuery, picker }}>{children}</Ctx.Provider>;
}

const POPULAR = ["SSC", "UPSC", "IBPS", "Railway", "PAN"];

const TRUST = [
  {
    Icon: Landmark,
    text: `${SITE_COUNTS.examKitForms} exams and forms; ${SITE_COUNTS.examKitFormsWithOfficialDate} checked against the official notice, with the date`,
  },
  { Icon: Gift, text: "Free, with no sign-up" },
];

const SEARCH_ID = "exam-search";
/** From the list, which starts a screen below the search box on a phone. */
export const focusExamSearch = () => document.getElementById(SEARCH_ID)?.focus();

const scrollToPicker = () =>
  document.getElementById("exam-picker")?.scrollIntoView({ behavior: "smooth", block: "start" });

/**
 * Hero-left controls: search + popular tags + trust points. Matches the blog
 * hero's search/chip stack. Filters the exam picker below via the shared context.
 */
export function ExamSearchControls() {
  const { query, setQuery, picker } = useExamSearch();
  const typed = query.trim();
  const { exams: found, closest } = findExams(typed ? picker.current?.exams ?? [] : [], typed);
  // "police" is SSC's too (Delhi Police), but the exam that is called so is the one meant.
  const first = found.find(({ name }) => name.toLowerCase().includes(typed.toLowerCase())) ?? found[0];
  const showList = () => {
    picker.current?.showList();
    scrollToPicker();
  };
  // A Popular button goes away as it is pressed: the keyboard goes on from the match in its place.
  const firstMatch = React.useRef<HTMLButtonElement>(null);
  const choosePopular = (name: string) => {
    flushSync(() => setQuery(name));
    firstMatch.current?.focus({ preventScroll: true });
    showList();
  };

  return (
    <div className="mt-6">
      {/* Search */}
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} />
        <input
          id={SEARCH_ID}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && showList()}
          placeholder="Search your exam (e.g. SSC, UPSC, IBPS, RRB)…"
          aria-label="Search exams"
          className="h-11 w-full rounded-xl border border-hairline bg-card pl-10 pr-9 text-base text-ink sm:text-[14px] outline-none transition-colors placeholder:text-muted-foreground focus:border-brand/40 focus:ring-1 focus:ring-brand/20"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Popular tags. While something is typed the first match takes their place: the list is
          a screen further down, behind the phone's keyboard. */}
      <div className="relative mt-3">
        <div className={`flex flex-wrap items-center gap-1.5 ${typed ? "invisible" : ""}`}>
          <span className="text-xs font-semibold text-muted-foreground">Popular:</span>
          {POPULAR.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => choosePopular(t)}
              className="rounded-full border border-hairline bg-card px-2.5 py-1 text-[12px] font-medium text-ink transition-colors hover:bg-accent"
            >
              {t}
            </button>
          ))}
        </div>
        <div role="status" className="absolute inset-x-0 -top-1 flex max-w-md items-center gap-2 text-[14px]">
          {typed && found.length === 0 && (
            <span className="min-w-0 truncate py-1 text-muted-foreground">No exam matches “{typed}”.</span>
          )}
          {first && (
            <>
              {closest && <span className="shrink-0 text-xs font-semibold text-muted-foreground">Closest:</span>}
              <button
                ref={firstMatch}
                type="button"
                onClick={() => picker.current?.open(first.id)}
                className="h-9 min-w-0 truncate rounded-lg border border-brand bg-card px-3 font-semibold text-brand hover:bg-accent"
              >
                {first.name}
              </button>
              {found.length > 1 && (
                <button type="button" onClick={showList} className="h-9 shrink-0 font-semibold text-brand hover:underline">
                  +{found.length - 1} more
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Trust points */}
      <ul className="mt-5 space-y-2.5">
        {TRUST.map(({ Icon, text }) => (
          <li key={text} className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft">
              <Icon className="h-3.5 w-3.5 text-brand" strokeWidth={2} />
            </span>
            <span className="text-[12px] leading-snug text-ink">{text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
