"use client";

import * as React from "react";

/**
 * Year-end snow, by the visitor's own date: 15 Dec to 7 Jan. Turns itself off,
 * so no cleanup deploy is needed.
 */
export function isSnowSeason(now: Date = new Date()): boolean {
  const day = now.getDate();
  return (now.getMonth() === 11 && day >= 15) || (now.getMonth() === 0 && day <= 7);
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
export function HeaderSnow() {
  // Off in the static HTML; added in the browser when the date calls for it.
  const [active, setActive] = React.useState(false);
  React.useEffect(() => {
    setActive(isSnowSeason());
  }, []);
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="header-snow"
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
