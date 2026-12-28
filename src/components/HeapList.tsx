"use client";

import type { Reason, Scored } from "@/lib/planner";
import type { Strings } from "@/lib/strings";
import Icon from "./Icon";
import { DemoTag } from "./ShiftPlan";

type Props = {
  t: Strings;
  heaps: Scored[];
  planned: Map<string, number>;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onShowMap: () => void;
  onClear: (id: string) => void;
  onWater: (id: string) => void;
  onRemove: (id: string) => void;
};

/** Landmark names come from OpenStreetMap in English, so they carry their own lang. */
export function Near({ t, name }: { t: Strings; name: string | null }) {
  return name ? <>{t.near[0]}<span lang="en">{name}</span>{t.near[1]}</> : <>{t.noLandmark}</>;
}

/** Plain reasons for the score, biggest first. */
export function reasons(h: Scored, t: Strings) {
  const text: Record<Reason, string> = { size: t.sizes[h.size], days: t.days(h.days), water: t.water, drain: t.drain, sensitive: t.sensitive };
  return (Object.keys(text) as Reason[]).filter((k) => k === "size" || k === "days" || (k === "water" ? h.water : h.parts[k] > 0)).sort((a, b) => h.parts[b] - h.parts[a]).map((k) => text[k]);
}

export default function HeapList({ t, heaps, planned, selected, onSelect, onShowMap, onClear, onWater, onRemove }: Props) {
  const action = "flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold";
  return (
    <ol className="divide-y divide-rule">
      {heaps.map((h, i) => {
        const on = h.id === selected, stop = planned.get(h.id);
        return (
          <li key={h.id} id={`heap-${h.id}`} className={`scroll-my-24 ${on ? "bg-paper" : ""}`}>
            <button aria-expanded={on} onClick={() => onSelect(on ? null : h.id)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-paper">
              <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${stop ? "bg-brand text-white" : "border-2 border-dashed border-ink"}`}>
                <span className="sr-only">{t.heap(i + 1)}</span><span aria-hidden>{i + 1}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words font-semibold"><Near t={t} name={h.near} /></span>
                <span className="block text-sm">{reasons(h, t).join(" · ")}</span>
                <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-soft">
                  {stop ? t.stopNo(stop) : t.notInPlan}
                  {(h.reports ?? 1) > 1 && <span>{t.times(h.reports!)}</span>}
                  {h.demo && <DemoTag t={t} />}
                </span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                <span className="sr-only">{t.score} </span><b className="text-xl">{h.score}</b><span className="text-sm text-soft">/100</span>
                <Icon name="down" className={`ml-auto mt-1 text-soft ${on ? "rotate-180" : ""}`} />
              </span>
            </button>
            {on && (
              <div className="flex flex-wrap gap-2 px-4 pb-4">
                <button onClick={() => onClear(h.id)} className={`${action} border-brand text-brand`}><Icon name="check" />{t.markCleared}</button>
                <button role="switch" aria-checked={h.water} onClick={() => onWater(h.id)} className={`${action} border-rule`}>
                  <Icon name="drop" />{t.waterToggle}: <b>{h.water ? t.yes : t.no}</b>
                </button>
                <button onClick={() => onRemove(h.id)} className={`${action} border-rule text-soft hover:text-ink`}><Icon name="trash" />{t.remove}</button>
                <button onClick={onShowMap} className={`${action} border-rule lg:hidden`}><Icon name="pin" />{t.showOnMap}</button>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
