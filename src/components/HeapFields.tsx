"use client";

import { useId } from "react";
import type { Strings } from "@/lib/strings";

export type Fields = { size: 1 | 2 | 3 | null; days: number | null; water: boolean | null };

const chip = "flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-rule px-2 py-2 text-center has-checked:border-brand has-checked:bg-brand has-checked:font-bold has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus";

/** What a person says about a heap: size, days and standing water. */
export default function HeapFields({ t, value, onChange }: { t: Strings; value: Fields; onChange: (f: Fields) => void }) {
  const id = useId();
  const radios = <K extends keyof Fields>(key: K, legend: string, cols: string, options: [Fields[K], string][]) => (
    <fieldset>
      <legend className="mb-2 font-bold">{legend}</legend>
      <div className={`grid gap-2 ${cols}`}>
        {options.map(([v, label]) => (
          <label key={label} className={chip}>
            <input type="radio" name={id + key} className="sr-only" checked={value[key] === v} onChange={() => onChange({ ...value, [key]: v })} />{label}
          </label>
        ))}
      </div>
    </fieldset>
  );
  return (
    <>
      {radios("size", t.sizeStep, "grid-cols-3", ([1, 2, 3] as const).map((n) => [n, t.sizes[n]]))}
      {radios("days", t.daysStep, "grid-cols-4", [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [n, n === 0 ? t.today : n === 7 ? "7+" : `${n}`]))}
      {radios("water", t.waterStep, "grid-cols-2", [[true, t.yes], [false, t.no]])}
    </>
  );
}
