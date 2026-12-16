"use client";

import * as React from "react";

/**
 * Seasonal window: 15 Dec – 26 Dec (local browser date).
 * Turns itself off automatically on 27 Dec so no cleanup deploy is needed.
 */
export function isChristmasSeason(now: Date = new Date()): boolean {
  return now.getMonth() === 11 && now.getDate() >= 15 && now.getDate() <= 26;
}

function useChristmasSeason(): boolean {
  const [active, setActive] = React.useState(false);
  React.useEffect(() => {
    setActive(isChristmasSeason());
  }, []);
  return active;
}

const FLAKES = [
  { left: "4%",  size: 3,   dur: "6.4s", delay: "-1.2s", drift: "10px",  opacity: 0.65 },
  { left: "10%", size: 2,   dur: "8.1s", delay: "-4.5s", drift: "-8px",  opacity: 0.45 },
  { left: "16%", size: 3.5, dur: "5.8s", delay: "-2.8s", drift: "12px",  opacity: 0.70 },
  { left: "23%", size: 2.5, dur: "7.3s", delay: "-0.6s", drift: "-10px", opacity: 0.50 },
  { left: "30%", size: 3,   dur: "6.9s", delay: "-5.1s", drift: "8px",   opacity: 0.60 },
  { left: "37%", size: 2,   dur: "8.4s", delay: "-3.2s", drift: "-6px",  opacity: 0.40 },
  { left: "44%", size: 3.5, dur: "5.6s", delay: "-1.9s", drift: "11px",  opacity: 0.72 },
  { left: "51%", size: 2.5, dur: "7.5s", delay: "-6.0s", drift: "-9px",  opacity: 0.50 },
  { left: "58%", size: 3,   dur: "6.2s", delay: "-0.9s", drift: "9px",   opacity: 0.65 },
  { left: "65%", size: 2,   dur: "8.0s", delay: "-4.0s", drift: "-7px",  opacity: 0.42 },
  { left: "72%", size: 3.5, dur: "5.9s", delay: "-2.3s", drift: "10px",  opacity: 0.68 },
  { left: "78%", size: 2.5, dur: "7.1s", delay: "-5.4s", drift: "-11px", opacity: 0.52 },
  { left: "84%", size: 3,   dur: "6.6s", delay: "-1.5s", drift: "8px",   opacity: 0.62 },
  { left: "90%", size: 2,   dur: "7.8s", delay: "-3.7s", drift: "-8px",  opacity: 0.45 },
  { left: "95%", size: 3,   dur: "6.0s", delay: "-2.1s", drift: "7px",   opacity: 0.60 },
] as const;

/**
 * Subtle CSS-only snowfall confined to the dark navbar header.
 * Never touches photos, tool controls, or ads (pointer-events-none, CLS = 0).
 */
export function ChristmasHeaderSnow() {
  const active = useChristmasSeason();
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="christmas-header-snow"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
    >
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="ep-snowflake"
          style={
            {
              left: f.left,
              width: f.size,
              height: f.size,
              opacity: f.opacity,
              animationDuration: f.dur,
              animationDelay: f.delay,
              "--snow-drift": f.drift,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/**
 * Crisp Santa cap perched on the top-left corner of the header LogoMark.
 * Overlaid absolutely so the header height and CLS stay 0.
 */
export function ChristmasSantaCap() {
  const active = useChristmasSeason();
  if (!active) return null;

  return (
    <svg
      aria-hidden="true"
      data-testid="christmas-santa-cap"
      viewBox="0 0 36 28"
      className="pointer-events-none absolute -left-2 -top-2.5 h-5 w-6 -rotate-12 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Main crimson cap */}
      <path
        d="M5 20 C7 9, 17 3, 27 8 C23 11, 22 14, 24 19 Z"
        fill="#D92D20"
      />
      {/* Deeper fold shadow along the right edge */}
      <path
        d="M17 6 C21 6, 25 7, 27 8 C23 11, 22 14, 24 19 L20 19 C19 14, 19 10, 17 6 Z"
        fill="#B42318"
      />
      {/* Drooping tail to pom-pom */}
      <path
        d="M25 7 C29 8, 31 11, 30 14 C28 13, 26 11, 24 10 Z"
        fill="#D92D20"
      />
      {/* White fur brim */}
      <rect x="3" y="18" width="22" height="5.2" rx="2.6" fill="#FFFFFF" />
      {/* White pom-pom */}
      <circle cx="30.5" cy="14.5" r="3.4" fill="#FFFFFF" />
    </svg>
  );
}
