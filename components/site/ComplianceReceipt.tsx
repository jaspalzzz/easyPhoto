import { CheckCircle2, AlertTriangle, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ReceiptCheck {
  /** What was checked, e.g. "File size". */
  label: string;
  /** The achieved value, e.g. "24.3 KB (within 20–50 KB)". */
  value: string;
  /** Pass/fail for this line; null when it couldn't be checked. */
  ok: boolean | null;
  /** The check is still running. */
  pending?: boolean;
  /**
   * Never shown: a value as long as the one the check usually ends with, so
   * the line keeps one height from "still checking…" to its result. Give it
   * with every result of that check, not only while it runs.
   */
  holds?: string;
}

/**
 * A pre-submission receipt for the measurable checks the tool performs.
 */
export function ComplianceReceipt({
  requirement,
  checks,
  uncheckedHeading = checks.filter((c) => c.ok === null).length > 1
    ? `Some checks weren't completed for ${requirement}`
    : `One check wasn't completed for ${requirement}`,
  className,
}: {
  /** The named requirement, e.g. "SSC (Staff Selection Commission)". */
  requirement: string;
  checks: ReceiptCheck[];
  /** When nothing failed, but something couldn't be checked. */
  uncheckedHeading?: string;
  className?: string;
}) {
  const allOk = checks.every((c) => c.ok);
  const anyFailed = checks.some((c) => c.ok === false);
  const headings = [
    `No measurable issues detected for ${requirement}`,
    `Review the marked ${requirement} measurements`,
    `Still checking the photo for ${requirement}`,
    uncheckedHeading,
  ];
  const heading = allOk
    ? headings[0]
    : anyFailed
      ? headings[1]
      : checks.some((c) => c.pending)
        ? headings[2]
        : headings[3];
  // Only a receipt with a check that may still change holds its heading.
  const held = checks.some((c) => c.holds);

  return (
    <div
      role="status"
      className={cn(
        "ep-fade-in rounded-xl border p-4 sm:p-5",
        allOk
          ? "border-[hsl(142_50%_45%/0.4)] bg-[hsl(142_55%_45%/0.07)]"
          : "border-[hsl(38_92%_50%/0.4)] bg-[hsl(38_92%_50%/0.07)]",
        className
      )}
    >
      <p className="flex items-start gap-2 text-sm font-semibold text-ink">
        {allOk ? (
          <CheckCircle2
            className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[hsl(142_55%_34%)]"
            strokeWidth={2}
          />
        ) : (
          <AlertTriangle
            className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[hsl(32_80%_42%)]"
            strokeWidth={2}
          />
        )}
        {/* At 200% text "measurable" is wider than the box on a phone. */}
        <span className={cn("min-w-0 [overflow-wrap:anywhere]", held && "grid")}>
          <span className={held ? "col-start-1 row-start-1" : undefined}>{heading}</span>
          {/* A check that lands later changes the heading; hold the tallest. */}
          {held &&
            headings.map((h) => (
              <span key={h} aria-hidden className="invisible col-start-1 row-start-1">
                {h}
              </span>
            ))}
        </span>
      </p>

      <dl className="mt-3 space-y-1.5">
        {checks.map((c) => (
          <div key={c.label} className="flex items-baseline justify-between gap-3 text-[14px]">
            <dt className="text-ink-soft">{c.label}</dt>
            <dd
              className={cn(
                "text-right font-mono font-medium tabular-nums",
                c.holds && "grid justify-items-end",
                c.ok ? "text-ink" : "text-[hsl(32_80%_38%)]"
              )}
            >
              <span className={c.holds ? "col-start-1 row-start-1" : undefined}>
                {c.ok ? "✓ " : c.ok === null ? "– " : "✗ "}
                {c.value}
              </span>
              {c.holds && (
                <span aria-hidden className="invisible col-start-1 row-start-1">
                  ✗ {c.holds}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-3 flex items-start gap-1.5 border-t border-ink/10 pt-2.5 text-xs text-ink-soft">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" strokeWidth={1.75} />
        {allOk
          ? "No detectable issues found. The file is on your device only — nothing was uploaded."
          : "Review the marked line and confirm the current portal instructions before submitting."}
      </p>
    </div>
  );
}
