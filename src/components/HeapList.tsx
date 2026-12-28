"use client";

import { level, type Level, type Saved } from "@/lib/heaps";
import type { Reason, Scored } from "@/lib/planner";
import type { Strings } from "@/lib/strings";
import Icon from "./Icon";
import { DemoTag } from "./ShiftPlan";

type Props = {
  canClear: boolean;
  canEdit: boolean;
  t: Strings;
  heaps: (Scored & Saved)[];
  planned: Map<string, number>;
  shared: boolean; // a team list is in use, so say which heaps are not on it
  selected: string | null;
  onSelect: (id: string | null) => void;
  onShowMap: () => void;
  onClear: (id: string) => void;
  onWater: (id: string) => void;
  onRemove: (id: string) => void;
};

const CHIP: Record<Level, string> = { high: "bg-high-tint text-high", medium: "bg-note-tint text-note", low: "bg-paper text-ink border border-rule" };

const BAR: Record<Level, string> = { high: "bg-high", medium: "bg-sun", low: "bg-soft/60" };

/** Landmark names come from OpenStreetMap in English, so they carry their own lang. */
export function Near({ t, name }: { t: Strings; name: string | null }) {
  return name ? <>{t.near[0]}<span lang="en">{name}</span>{t.near[1]}</> : <>{t.noLandmark}</>;
}

/** Plain reasons for the score, biggest first. */
export function reasons(h: Scored, t: Strings) {
  const text: Record<Reason, string> = { size: t.sizes[h.size], days: t.days(h.days), water: t.water, drain: t.drain, sensitive: t.sensitive };
  return (Object.keys(text) as Reason[]).filter((k) => k === "size" || k === "days" || (k === "water" ? h.water : h.parts[k] > 0)).sort((a, b) => h.parts[b] - h.parts[a]).map((k) => text[k]);
}

export default function HeapList({ canClear, canEdit, t, heaps, planned, shared, selected, onSelect, onShowMap, onClear, onWater, onRemove }: Props) {
  const action = "flex min-h-11 items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm font-semibold";
  return (
    <ol className="divide-y divide-rule">
      {heaps.map((h, i) => {
        const on = h.id === selected, stop = planned.get(h.id);
        return (
          <li key={h.id} id={`heap-${h.id}`} className={`scroll-my-24 ${on ? "bg-tint shadow-[inset_4px_0_0_var(--color-brand)]" : ""}`}>
            <button aria-expanded={on} onClick={() => onSelect(on ? null : h.id)} className="flex w-full items-start gap-3 px-5 py-4 text-left hover:bg-tint/60">
              <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${stop ? "bg-brand text-white" : "border-2 border-dashed border-ink"}`}>
                <span className="sr-only">{t.heap(i + 1)}</span><span aria-hidden>{i + 1}</span>
              </span>
              {/* eslint-disable-next-line @next/next/no-img-element -- small data URL */}
              {h.before && <img src={h.before} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />}
              <span className="min-w-0 flex-1">
                <span className="block break-words font-bold"><Near t={t} name={h.near} /></span>
                <span className="block text-sm">{reasons(h, t).join(" · ")}</span>
                <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-soft">
                  <span className={`rounded-full px-2 py-0.5 font-semibold leading-tight ${CHIP[level(h.score)]}`}>{t.levels[level(h.score)]}</span>
                  {stop ? t.stopNo(stop) : t.notInPlan}
                  {(h.reports ?? 1) > 1 && <span>{t.times(h.reports!)}</span>}
                  {h.demo && <DemoTag t={t} />}
                  {(h.from === "queued" || (shared && !h.from && !h.demo)) && <span className="rounded-full border border-note px-2 leading-tight text-note">{h.from ? t.waiting : t.localOnly}</span>}
                </span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                <span className="sr-only">{t.score} </span><b className="font-display text-2xl font-extrabold leading-none">{h.score}</b><span className="text-sm text-soft">/100</span>
                <span aria-hidden className="mt-1.5 block h-1.5 w-16 overflow-hidden rounded-full bg-rule"><i className={`block h-full rounded-full ${BAR[level(h.score)]}`} style={{ width: `${h.score}%` }} /></span>
                <Icon name="down" className={`ml-auto mt-1 text-soft ${on ? "rotate-180" : ""}`} />
              </span>
            </button>
            {on && (
              <div className="flex flex-wrap gap-2 px-5 pb-4">
                {canClear && h.from !== "queued" && <button onClick={() => onClear(h.id)} className={`${action} border-brand bg-brand! text-white`}><Icon name="check" />{t.markCleared}</button>}
                {canEdit && h.from !== "queued" && <button role="switch" aria-checked={h.water} onClick={() => onWater(h.id)} className={`${action} border-rule`}>
                  <Icon name="drop" />{t.waterToggle}: <b>{h.water ? t.yes : t.no}</b>
                </button>}
                {h.from !== "server" && <button onClick={() => onRemove(h.id)} className={`${action} border-rule text-soft hover:text-ink`}><Icon name="trash" />{t.remove}</button>}
                <button onClick={onShowMap} className={`${action} border-rule lg:hidden`}><Icon name="pin" />{t.showOnMap}</button>
                {h.from === "server" && <p className="w-full text-sm text-soft">{t.noDelete}</p>}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
