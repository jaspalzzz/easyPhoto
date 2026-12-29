/**
 * Waits until the browser has drawn what was just changed. Work that holds the
 * page goes after it: otherwise a tap shows nothing until that work is done.
 */
export const nextPaint = () =>
  new Promise<void>((resolve) => {
    const afterDrawing = () => setTimeout(resolve, 0);
    // A page in the background is not drawn.
    if (document.hidden) afterDrawing();
    // Two frames: on a slow phone React's change comes just after the first.
    else requestAnimationFrame(() => requestAnimationFrame(afterDrawing));
  });
