"use client";

import { useEffect, useRef, useState } from "react";
import { findHeaps, loadHeapModel, sizeOf, thumbnail, type Box } from "@/lib/heapDetector";
import type { Strings } from "@/lib/strings";
import Icon from "./Icon";

export type Checked = { state: "busy" | "failed" | "bad" | "done"; boxes: Box[]; thumb?: string };

/** Yellow boxes over a photo or video that fills the parent. */
export function Boxes({ boxes, w, h }: { boxes: Box[]; w: number; h: number }) {
  return boxes.map((b, i) => (
    <div
      key={i} aria-hidden className="pointer-events-none absolute rounded border-[3px] border-[#ffd21f] outline-2 outline-ink"
      style={{ left: `${(b.x / w) * 100}%`, top: `${(b.y / h) * 100}%`, width: `${(b.w / w) * 100}%`, height: `${(b.h / h) * 100}%` }}
    />
  ));
}

/** Take or choose a photo, look for heaps in it on this device, and show what was marked. */
export default function PhotoCheck({ t, onCheck, say }: { t: Strings; onCheck: (c: Checked) => void; say: (c: Checked) => string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [check, setCheck] = useState<Checked>({ state: "busy", boxes: [] });
  const [dim, setDim] = useState({ w: 1, h: 1 });
  const latest = useRef<string | null>(null);

  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  useEffect(() => () => { latest.current = null; }, []); // closed: ignore a check still running

  const report = (c: Checked) => { setCheck(c); onCheck(c); };
  const choose = (f: File) => {
    latest.current = URL.createObjectURL(f);
    setSrc(latest.current);
    report({ state: "busy", boxes: [] });
  };
  const run = async (img: HTMLImageElement, from: string) => {
    const thumb = thumbnail(img);
    setDim(sizeOf(img));
    report({ state: "busy", boxes: [], thumb });
    let result: Checked = { state: "failed", boxes: [], thumb };
    try {
      if (await loadHeapModel()) result = { state: "done", boxes: await findHeaps(img), thumb };
    } catch (e) {
      console.warn("Photo check failed", e);
    }
    if (latest.current === from) report(result); // another photo may have been chosen meanwhile
  };

  const input = (label: string, camera: boolean) => (
    <label className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-center font-semibold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus ${camera ? "border-brand text-brand" : "border-rule"}`}>
      {camera && <Icon name="camera" />}{label}
      <input
        type="file" accept="image/*" capture={camera ? "environment" : undefined} className="sr-only"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) choose(f); e.target.value = ""; }}
      />
    </label>
  );

  return (
    <div>
      <div className="grid grid-cols-2 gap-2">{input(t.takePhoto, true)}{input(t.choosePhoto, false)}</div>
      {src && (
        <>
          {check.state !== "bad" && (
            <div className="mt-3 flex justify-center">
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob, nothing to optimise */}
                <img key={src} src={src} alt={t.photoAlt} onLoad={(e) => run(e.currentTarget, src)} onError={() => report({ state: "bad", boxes: [] })} className="max-h-72 w-auto max-w-full rounded-xl" />
                <Boxes boxes={check.boxes} {...dim} />
              </div>
            </div>
          )}
          <p role="status" className="mt-2">{check.state === "bad" ? t.photoBad : say(check)}</p>
        </>
      )}
    </div>
  );
}
