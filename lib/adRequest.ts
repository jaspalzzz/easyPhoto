/**
 * How far ahead of the visitor an ad slot asks Google for its ad: two screens
 * above or below the visible part of the page. Measured 3 Dec 2026 on the live
 * site as a low-end phone (6× slower CPU, 1.6 Mbps): with every slot requested
 * at load, the ads doubled load time (2.9 s → 8.1 s on /tools/sign-image/) and
 * data (544 → 1022 KB). Slots far down a long page are reached by few
 * visitors, so they now wait until the visitor scrolls near them. Two screens
 * leave time for the ad to arrive before the slot comes into view, even on a
 * slow connection.
 */
export const AD_REQUEST_MARGIN = "200% 0px";

/**
 * Calls `request` once, when `slot` is laid out (AdSense refuses a slot with
 * no width: "No slot size for availableWidth=0") and within
 * AD_REQUEST_MARGIN of the screen. A slot hidden with display:none (a side
 * unit on a narrow screen) never intersects, so it is never requested unless
 * the screen grows to show it. Returns a cleanup function.
 */
export function requestWhenNear(slot: HTMLElement, request: () => void): () => void {
  let done = false;
  const fire = () => {
    if (done) return;
    done = true;
    request();
  };

  if (typeof IntersectionObserver === "function") {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && slot.offsetWidth > 0) {
          observer.disconnect();
          fire();
        }
      },
      { rootMargin: AD_REQUEST_MARGIN },
    );
    observer.observe(slot);
    return () => observer.disconnect();
  }

  // No IntersectionObserver (very old browsers): ask as soon as the slot has
  // a width, as before.
  if (slot.offsetWidth > 0) {
    fire();
    return () => {};
  }
  if (typeof ResizeObserver !== "function") return () => {};
  const resize = new ResizeObserver(() => {
    if (slot.offsetWidth > 0) {
      resize.disconnect();
      fire();
    }
  });
  resize.observe(slot);
  return () => resize.disconnect();
}
