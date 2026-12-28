"use client";

import type { Saved } from "@/lib/heaps";
import type { Lang, Strings } from "@/lib/strings";
import Icon from "./Icon";
import { DemoTag } from "./ShiftPlan";

type Props = { t: Strings; lang: Lang; heaps: Saved[]; onBack: (h: Saved) => void; onRemove: (h: Saved) => void };

export default function ClearedList({ t, lang, heaps, onBack, onRemove }: Props) {
  const date = new Intl.DateTimeFormat(lang === "hi" ? "hi-IN-u-nu-latn" : "en-IN", { dateStyle: "medium", timeStyle: "short" });
  const picture = (src: string | undefined, label: string) => (
    <figure className="min-w-0">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- small data URL
        <img src={src} alt={label} className="aspect-[4/3] w-full rounded-lg object-cover" />
      ) : (
        <div className="grid aspect-[4/3] place-items-center rounded-lg bg-paper p-1 text-center text-sm text-soft">{t.noPicture}</div>
      )}
      <figcaption className="text-sm">{label}</figcaption>
    </figure>
  );
  return (
    <details className="border-t border-rule">
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 font-semibold"><Icon name="down" />{t.cleared(heaps.length)}</summary>
      <ul className="divide-y divide-rule">
        {[...heaps].sort((a, b) => (b.clearedAt ?? 0) - (a.clearedAt ?? 0)).map((h) => (
          <li key={h.id} className="px-4 py-3">
            <div className="grid grid-cols-2 gap-2">{picture(h.before, t.before)}{picture(h.after, t.after)}</div>
            <p className="mt-1 text-sm">{t.checks[h.check ?? "no-photo"]}</p>
            <p className="flex flex-wrap items-center gap-2 text-sm text-soft">{h.clearedAt && date.format(h.clearedAt)}{h.demo && <DemoTag t={t} />}</p>
            <div className="mt-2 flex flex-wrap gap-2 text-sm font-semibold">
              {h.from !== "server" && <button onClick={() => onBack(h)} className="min-h-11 rounded-xl border border-rule px-3">{t.putBack}</button>}
              <button onClick={() => onRemove(h)} className="flex min-h-11 items-center gap-2 rounded-xl border border-rule px-3 text-soft"><Icon name="trash" />{t.remove}</button>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
