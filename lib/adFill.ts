/**
 * How long a requested ad slot may wait for Google's answer before its space
 * is folded away. AdSense marks every answered slot with data-ad-status
 * ("filled" or "unfilled") within a second or two. A slot that never gets one
 * had its request blocked (Safari tracking protection, a content blocker), and
 * would otherwise leave an empty "Advertisement" box in the page. 10 s, not
 * less, gives slow connections time (owner, 2 Dec 2026); an ad that arrives
 * even later still opens the slot again.
 */
export const AD_STALL_MS = 10_000;

/**
 * Watches one requested <ins class="adsbygoogle"> and reports whether its
 * space should be hidden: after `stallMs` with no answer, or when Google says
 * "unfilled". A late "filled" brings it back, so a slow ad is never lost.
 * Returns a cleanup function.
 */
export function watchAdFill(
  ins: Element,
  onFoldChange: (folded: boolean) => void,
  stallMs: number = AD_STALL_MS,
): () => void {
  const update = () => {
    const status = ins.getAttribute("data-ad-status");
    if (status === "filled") onFoldChange(false);
    else if (status === "unfilled") onFoldChange(true);
  };
  const timer = window.setTimeout(() => {
    if (!ins.hasAttribute("data-ad-status")) onFoldChange(true);
  }, stallMs);
  const observer = new MutationObserver(update);
  observer.observe(ins, { attributes: true, attributeFilter: ["data-ad-status"] });
  update();
  return () => {
    window.clearTimeout(timer);
    observer.disconnect();
  };
}
