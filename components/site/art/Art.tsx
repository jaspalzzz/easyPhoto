/**
 * Drops the line breaks and comments that keep the drawings readable here, so
 * they are not sent to the visitor.
 */
export function compactMarkup(markup: string): string {
  return markup.replace(/<!--.*?-->/g, "").replace(/\n\s*/g, "");
}

/**
 * One decorative drawing.
 *
 * Its shapes are a constant string, not JSX, for low-end phones: React then
 * has one node per drawing to load and hydrate instead of twenty or more.
 *
 * Everything in this folder is for server components. A client component gets
 * its drawing as a prop from the page, because an import would put the whole
 * file into the JavaScript bundle (test/refinedDesign.test.tsx checks this).
 */
export function Art({
  viewBox,
  body,
  className = "rf-art",
  fit,
}: {
  viewBox: string;
  /** Trusted, constant SVG markup. */
  body: string;
  className?: string;
  /** SVG preserveAspectRatio. Leave out to fit the whole drawing. */
  fit?: string;
}) {
  return (
    <svg
      viewBox={viewBox}
      preserveAspectRatio={fit}
      className={className}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: compactMarkup(body) }}
    />
  );
}
