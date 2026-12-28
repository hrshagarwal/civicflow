"use client";

import { compare, navUrl, normalise, PRIORITY, REASONS } from "@/lib/heaps";
import { LOAD_M3, MAX_STOPS, WEIGHTS, type planShift, type Scored, type Weights } from "@/lib/planner";
import type { Strings } from "@/lib/strings";
import { Near } from "./HeapList";
import Icon from "./Icon";

type Props = {
  editable?: boolean;
  t: Strings;
  ranked: Scored[];
  plan: ReturnType<typeof planShift>;
  limit: number; // km
  onLimit: (km: number) => void;
  capacity: number; // m3
  onCapacity: (m3: number) => void;
  weights: Weights; // as set on the sliders, before scaling to 100
  onWeights: (w: Weights) => void;
  onSelect: (id: string) => void;
};

export default function ShiftPlan({ editable = true, t, ranked, plan, limit, onLimit, capacity, onCapacity, weights, onWeights, onSelect }: Props) {
  const { best, nearest, priority, skipped } = plan;
  const rankOf = (h: Scored) => ranked.findIndex((r) => r.id === h.id) + 1;
  const rules = [[t.nearestFirst, nearest], [t.highestFirst, priority]] as const;
  const next = best.stops[0];
  const share = normalise(weights), allZero = REASONS.every((k) => weights[k] === 0);
  const badge = (h: Scored, on: boolean) => (
    <span aria-hidden className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${on ? "bg-brand text-white" : "border-2 border-dashed border-ink"}`}>{rankOf(h)}</span>
  );

  return (
    <section aria-labelledby="plan-title" className="rounded-2xl bg-card p-5 shadow-card">
      <h2 id="plan-title" className="mb-3 flex flex-wrap items-center gap-2 text-xl font-extrabold">
        {t.planTitle}
        {best.stops.some((h) => h.demo) && <DemoTag t={t} />}
      </h2>

      <fieldset disabled={!editable}>
      <Slider id="limit" label={t.limit} text={t.km(limit)} min={1} max={15} step={0.5} value={limit} onChange={onLimit} />
      <Slider id="capacity" label={t.capacity} text={t.m3(capacity)} min={1} max={15} step={0.5} value={capacity} onChange={onCapacity} />
      </fieldset>

      {ranked.length > MAX_STOPS && <p className="mb-2 text-sm text-note">{t.topOnly(MAX_STOPS, ranked.length)}</p>}

      {!next ? (
        ranked.length > 0 && <p>{t.noFit}</p>
      ) : (
        <>
          <table className="mt-2 w-full text-left tabular-nums">
            <thead className="text-sm text-soft">
              <tr>
                <th scope="col" className="py-1 font-normal"><span className="sr-only">{t.method}</span></th>
                {[t.stops, t.distance, t.points].map((h) => <th key={h} scope="col" className="py-1 pl-2 text-right align-bottom font-normal last:pr-3">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {[[t.ourPlan, best] as const, ...rules].map(([name, p], i) => (
                <tr key={name} className={i ? "border-t border-rule" : "bg-tint font-bold text-brand"}>
                  <th scope="row" className={`py-3 pl-3 font-[inherit] ${i ? "" : "rounded-l-xl"}`}>
                    {name}
                    <span aria-hidden className={`mt-1.5 block h-2 rounded-full ${i ? "bg-soft/35" : "bg-sun"}`} style={{ width: `${(p.points / Math.max(best.points, nearest.points, priority.points, 1)) * 100}%` }} />
                  </th>
                  <td className="py-3 pl-2 text-right align-top">{p.stops.length}</td>
                  <td className="whitespace-nowrap py-3 pl-2 text-right align-top">{t.km(p.metres / 1000)}</td>
                  <td className={`py-3 pl-2 pr-3 text-right align-top font-display font-extrabold leading-none ${i ? "text-xl" : "rounded-r-xl text-3xl"}`}>{p.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="mt-3 space-y-1 text-sm text-soft">
            {rules.map(([name, p]) => {
              const c = compare(best, p);
              return <li key={name}>{c.kind === "more" ? t.more(name, c.points, c.km) : c.kind === "shorter" ? t.shorter(name, c.km) : t.tie(name)}</li>;
            })}
          </ul>
          <p className="mt-2 text-sm">{t.load(t.m3(best.load), t.m3(capacity))}</p>

          <h3 className="mt-5 font-semibold">{t.order}</h3>
          <ol className="mt-1 flex flex-wrap items-center gap-1">
            {best.stops.map((h, i) => (
              <li key={h.id} className="flex items-center gap-1">
                {i > 0 && <span aria-hidden className="text-soft">→</span>}
                <button onClick={() => onSelect(h.id)} aria-label={`${t.stopNo(i + 1)}: ${t.heap(rankOf(h))}`} className="grid h-11 w-11 place-items-center rounded-full">{badge(h, true)}</button>
              </li>
            ))}
          </ol>

          <p className="mt-3 text-sm">
            <span className="text-soft">{t.nextStop}: </span>{t.heap(rankOf(next))} · <Near t={t} name={next.near} />
          </p>
          <a href={navUrl(next)} target="_blank" rel="noopener noreferrer" className="mb-3 mt-2 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 font-bold text-white hover:opacity-90">
            {t.openMaps} <Icon name="go" /> <span className="sr-only">({t.newTab})</span>
          </a>
        </>
      )}

      {skipped.length > 0 && (
        <Fold title={t.skippedTitle(skipped.length)}>
          <ul className="space-y-3">
            {skipped.map(({ heap, reason, cost }) => (
              <li key={heap.id} className="flex gap-3">
                {badge(heap, false)}
                <p className="min-w-0"><span className="sr-only">{t.heap(rankOf(heap))}. </span><b className="font-semibold"><Near t={t} name={heap.near} /></b><br />{t.skip[reason](cost)}</p>
              </li>
            ))}
          </ul>
        </Fold>
      )}

      <fieldset disabled={!editable}>
      <Fold title={t.weightsTitle}>
        <p className="mb-3 text-soft">{t.weightsNote}</p>
        {REASONS.map((k) => (
          <Slider key={k} id={`weight-${k}`} label={t.weights[k]} text={t.outOf(Math.round(share[k]))} min={0} max={50} step={5} value={weights[k]} onChange={(v) => onWeights({ ...weights, [k]: v })} />
        ))}
        {allZero && <p role="status" className="mb-2 text-note">{t.weightsZero}</p>}
        <button onClick={() => onWeights(WEIGHTS)} className="min-h-11 rounded-xl border border-rule px-3 font-semibold">{t.weightsReset}</button>
        <p className="mt-3">{t.levelsNote(PRIORITY.high, PRIORITY.medium)}</p>
        <p className="mt-2 text-soft">{t.howNote} {t.loadNote(LOAD_M3)}</p>
      </Fold>
      </fieldset>
    </section>
  );
}

function Slider({ id, label, text, onChange, ...range }: { id: string; label: string; text: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="-mb-1 flex items-baseline justify-between gap-3">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="whitespace-nowrap font-display text-lg font-extrabold">{text}</output>
      </div>
      <input id={id} type="range" {...range} aria-valuetext={text} onChange={(e) => onChange(+e.target.value)} style={{ "--fill": `${((range.value - range.min) / (range.max - range.min)) * 100}%` } as React.CSSProperties} className="range h-11 w-full cursor-pointer" />
    </div>
  );
}

const Fold = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <details className="border-t border-rule text-sm">
    <summary className="flex min-h-12 cursor-pointer items-center gap-2 text-base font-semibold"><Icon name="down" />{title}</summary>
    <div className="pb-3">{children}</div>
  </details>
);

export const DemoTag = ({ t }: { t: Strings }) => (
  <span className="whitespace-nowrap rounded-full border border-rule bg-paper px-2 py-0.5 text-sm font-normal leading-tight text-soft">{t.demo}</span>
);
