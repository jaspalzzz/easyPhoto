"use client";

import * as React from "react";
import type { SITE_COUNTS } from "@/components/site/siteCounts";

type Counts = Pick<typeof SITE_COUNTS, "countryPages" | "examPages" | "tools">;

/**
 * StatsBand — factual credibility strip with count-up animation.
 * Numbers animate from 0 → target when the band scrolls into view (once per session).
 * Every value counts pages a visitor can open (SITE_COUNTS plus the guide count),
 * so each number matches what its link leads to.
 */

interface Stat {
  num: number;
  suffix: string;
  label: string;
  sub: string;
}

/** The counts come from the server page so the registries behind them stay out of the client bundle. */
const buildStats = (counts: Counts, guideCount: number): Stat[] => [
  { num: counts.countryPages, suffix: "", label: "Countries & regions", sub: "Passport & visa photo sizes" },
  { num: counts.examPages,    suffix: "", label: "Exam & ID forms",     sub: "Each with its official source" },
  { num: counts.tools,        suffix: "", label: "Free tools",          sub: "Photo, ID & signature" },
  { num: guideCount,               suffix: "", label: "Guides",              sub: "Rules traced to the notice" },
];

function useCountUp(target: number, active: boolean, duration = 1100): number {
  // Initialize with the real target so the server-rendered HTML (what Googlebot
  // crawls) shows the actual number, not the animation start-value of 0.
  const [value, setValue] = React.useState(target);
  React.useEffect(() => {
    if (!active) return;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min((now - start) / duration, 1);
      setValue(Math.round((1 - (1 - p) ** 3) * target));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [active, target, duration]);
  return value;
}

/**
 * Renders without a <section> wrapper — intended to sit inside the hero
 * <section> as its bottom "foundation row", visually anchored to the hero.
 */
export function StatsBand({ counts, guideCount }: { counts: Counts; guideCount: number }) {
  const STATS = React.useMemo(() => buildStats(counts, guideCount), [counts, guideCount]);
  const statsRef = React.useRef<HTMLDivElement>(null);
  const [active, setActive] = React.useState(false);

  React.useEffect(() => {
    const el = statsRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setActive(true);
          obs.disconnect();
        }
      },
      { threshold: 0.4 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const c0 = useCountUp(STATS[0].num, active);
  const c1 = useCountUp(STATS[1].num, active);
  const c2 = useCountUp(STATS[2].num, active);

  const displayValues = [
    `${c0}${STATS[0].suffix}`,
    `${c1}${STATS[1].suffix}`,
    `${c2}${STATS[2].suffix}`,
    `${STATS[3].num}${STATS[3].suffix}`,
  ];

  return (
    <div className="rf-cover">
      <p>Sizes taken from what each authority publishes</p>
      <div
        ref={statsRef}
        role="group"
        aria-label="Site coverage statistics"
        className="rf-cover-row"
      >
        {/* data-final keeps the width of the finished number while it counts up (home.css) */}
        {STATS.map(({ num, suffix, label, sub }, i) => (
          <div
            key={label}
            role="group"
            aria-label={`${displayValues[i]} ${label}. ${sub}`}
            data-final={`${num}${suffix}`}
          >
            <span aria-hidden="true" className="rf-cover-no">{displayValues[i]}</span>
            <span aria-hidden="true" className="rf-cover-name">{label}</span>
            <span aria-hidden="true" className="rf-cover-sub">{sub}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
