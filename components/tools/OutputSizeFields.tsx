"use client";

import { DEFAULT_DPI, SIZE_UNITS, type OutputSizeFields as Fields, type SizeUnit } from "@/lib/outputSize";

const FIELD = "h-10 rounded-md border border-hairline-strong bg-background px-3 font-mono text-[14px]";
const UNIT_LABEL: Record<SizeUnit, string> = { px: "pixels", cm: "cm", mm: "mm", in: "inches" };

/** Width, height, unit, DPI and fit for the standalone KB resizer. */
export default function OutputSizeFields({
  value,
  onChange,
  disabled,
}: {
  value: Fields;
  onChange: (next: Fields) => void;
  disabled: boolean;
}) {
  const set = (patch: Partial<Fields>) => onChange({ ...value, ...patch });
  const box = (key: "width" | "height" | "dpi", label: string, placeholder: string) => (
    <label className="text-sm">
      <span className="eyebrow mb-1 block">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={value[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        placeholder={placeholder}
        disabled={disabled}
        className={`${FIELD} w-20`}
      />
    </label>
  );

  return (
    <div className="space-y-3 rounded-lg border border-hairline p-4">
      <div className="flex flex-wrap items-end gap-3">
        {box("width", "Width", "")}
        {box("height", "Height", "")}
        <label className="text-sm">
          <span className="eyebrow mb-1 block">Unit</span>
          <select
            value={value.unit}
            onChange={(e) => set({ unit: e.target.value as SizeUnit })}
            disabled={disabled}
            className={FIELD}
          >
            {SIZE_UNITS.map((u) => (
              <option key={u} value={u}>
                {UNIT_LABEL[u]}
              </option>
            ))}
          </select>
        </label>
        {box("dpi", "DPI", value.unit === "px" ? "" : String(DEFAULT_DPI))}
      </div>
      <fieldset className="text-sm" disabled={disabled}>
        <legend className="mb-1 text-muted-foreground">If your photo is a different shape</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {([["crop", "Crop the edges"], ["pad", "Add white edges"]] as const).map(([fit, label]) => (
            <label key={fit} className="inline-flex min-h-9 items-center gap-2">
              <input
                type="radio"
                name="output-size-fit"
                checked={value.fit === fit}
                onChange={() => set({ fit })}
                className="accent-brand"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
