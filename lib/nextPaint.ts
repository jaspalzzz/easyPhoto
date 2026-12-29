/**
 * Waits until the browser has drawn what was just changed. Work that holds the
 * page goes after it: otherwise a tap shows nothing until that work is done.
 */
export const nextPaint = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
    // A page in the background is not drawn.
    setTimeout(resolve, 100);
  });
