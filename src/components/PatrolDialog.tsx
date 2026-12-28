"use client";

import { useEffect, useRef, useState } from "react";
import { findHeaps, loadHeapModel, sizeOf, thumbnail, type Box } from "@/lib/heapDetector";
import { inArea, type CityKey, type LatLng, type NewHeap } from "@/lib/heaps";
import { metres, type City } from "@/lib/planner";
import type { Strings } from "@/lib/strings";
import HeapFields, { type Fields } from "./HeapFields";
import Modal from "./Modal";
import { Boxes } from "./PhotoCheck";

const IN_A_ROW = 3; // frames with a heap before a place is noted
const APART_M = 30; // nothing is noted this close to a known heap or place
const WEAK_M = 100; // a location worse than this is not worth noting

type Candidate = { id: number; p: LatLng; accuracy: number; thumb?: string };
type Phase = "idle" | "starting" | "on" | "review";
type Text = (t: Strings) => string;
type Props = { city: City; t: Strings; known: LatLng[]; onClose: () => void; onSave: (h: NewHeap) => void };

const position = () =>
  new Promise<GeolocationPosition>((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, maximumAge: 3000, timeout: 8000 }));

export default function PatrolDialog({ city, t, known, onClose, onSave }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<Text | null>(null);
  const [gps, setGps] = useState<Text>(() => (s: Strings) => s.patrolGpsWait);
  const [frames, setFrames] = useState(0);
  const [view, setView] = useState<{ boxes: Box[]; w: number; h: number }>({ boxes: [], w: 1, h: 1 });
  const [queue, setQueue] = useState<Candidate[]>([]);
  const [leaving, setLeaving] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const run = useRef<{ stop: () => void } | null>(null);
  const noted = useRef<LatLng[]>([]); // every place noted this session, dismissed ones included

  useEffect(() => () => run.current?.stop(), []);

  const start = async () => {
    run.current?.stop();
    let live = true, stream: MediaStream | null = null, watch = 0, lock: WakeLockSentinel | null = null;
    const me = {
      stop: () => {
        live = false;
        stream?.getTracks().forEach((track) => track.stop());
        navigator.geolocation?.clearWatch(watch);
        lock?.release().catch(() => {});
      },
    };
    run.current = me;
    const fail = (text: Text) => { if (live) { me.stop(); setError(() => text); setPhase(queue.length ? "review" : "idle"); } };
    const setPlace = (text: Text) => { if (live) setGps(() => text); };
    setError(null); setFrames(0); setPhase("starting"); setPlace((s) => s.patrolGpsWait);

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } });
    } catch (e) {
      return fail((s) => ((e as DOMException).name === "NotAllowedError" ? s.camDenied : s.camFailed));
    }
    if (!live) return stream.getTracks().forEach((track) => track.stop()); // closed while the permission was open
    const v = video.current!;
    v.srcObject = stream;
    stream.getVideoTracks()[0].onended = () => fail((s) => s.camFailed);
    await v.play().catch(() => {});
    if (navigator.geolocation)
      watch = navigator.geolocation.watchPosition(
        ({ coords: c }) => setPlace(inArea(city, [c.latitude, c.longitude]) ? (s) => s.patrolGpsOk(Math.round(c.accuracy)) : (s) => s.patrolOutside(`${s.areas[city.key as CityKey]}, ${s.cities[city.key as CityKey]}`)),
        (e) => setPlace(e.code === e.PERMISSION_DENIED ? (s) => s.patrolGpsDenied : (s) => s.patrolGpsWait),
        { enableHighAccuracy: true, maximumAge: 2000 },
      );
    else setPlace((s) => s.patrolGpsFailed);
    if (!(await loadHeapModel())) return fail((s) => s.patrolNoModel);
    if (!live) return;
    setPhase("on");
    navigator.wakeLock?.request("screen").then((l) => { if (live) lock = l; else l.release(); }).catch(() => {});

    const note = async (thumb?: string) => {
      let fix: GeolocationPosition;
      try {
        fix = await position();
      } catch (e) {
        const denied = (e as GeolocationPositionError).code === 1;
        return setPlace((s) => (denied ? s.patrolGpsDenied : s.patrolGpsFailed));
      }
      const p: LatLng = [fix.coords.latitude, fix.coords.longitude], accuracy = Math.round(fix.coords.accuracy);
      if (!live || !inArea(city, p)) return;
      if (accuracy > WEAK_M) return setPlace((s) => s.patrolGpsWeak(accuracy));
      if ([...known, ...noted.current].some((k) => metres(k, p) <= APART_M)) return;
      noted.current.push(p);
      setQueue((q) => [...q, { id: Date.now(), p, accuracy, thumb }]);
    };

    // One frame at a time: the next is taken only when the last answer is back.
    for (let row = 0; live; ) {
      if (v.readyState < 2 || !v.videoWidth) { await new Promise((r) => setTimeout(r, 200)); continue; }
      const thumb = row === IN_A_ROW - 1 ? thumbnail(v) : undefined;
      let boxes: Box[];
      try {
        boxes = await findHeaps(v);
      } catch {
        return fail((s) => s.patrolNoModel);
      }
      if (!live) return;
      setView({ boxes, ...sizeOf(v) });
      setFrames((n) => n + 1);
      row = boxes.length ? row + 1 : 0;
      if (row === IN_A_ROW) { row = 0; await note(thumb); }
      await new Promise((r) => setTimeout(r, 50));
    }
  };

  const stop = () => { run.current?.stop(); setPhase("review"); };
  const drop = (id: number) => { setQueue((q) => q.filter((c) => c.id !== id)); setLeaving(false); };
  const canClose = () => {
    if (!queue.length || leaving) return true;
    stop();
    setLeaving(true);
    return false;
  };
  const running = phase === "starting" || phase === "on";
  const primary = "min-h-12 w-full rounded-xl bg-brand px-4 py-2 font-bold text-white";

  return (
    <Modal
      title={t.patrolTitle} closeLabel={t.close} onClose={onClose} canClose={canClose}
      foot={
        leaving ? (
          <div role="alert">
            <p className="mb-2 font-semibold">{t.leaveWarn(queue.length)}</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setLeaving(false)} className={primary}>{t.stay}</button>
              <button onClick={onClose} className="min-h-12 rounded-xl border border-rule px-3 font-semibold">{t.leave}</button>
            </div>
          </div>
        ) : running ? (
          <button onClick={stop} className={primary}>{t.patrolStop}</button>
        ) : (
          <button onClick={start} className={queue.length ? "min-h-11 w-full rounded-xl border border-rule px-4 font-semibold" : primary}>{t.patrolStart}</button>
        )
      }
    >
      {error && <p role="alert" className="rounded-xl border-2 border-note px-3 py-2">{error(t)}</p>}
      {phase === "idle" && <ol className="list-decimal space-y-2 pl-6">{t.patrolHow.map((line) => <li key={line}>{line}</li>)}</ol>}

      <div className={running ? "" : "hidden"}>
        <p role="status" className="mb-2 text-lg font-bold">{phase === "starting" ? t.patrolStarting : t.patrolOn}</p>
        <div className="flex justify-center">
          <div className="relative">
            <video ref={video} muted playsInline aria-hidden className="max-h-[50dvh] w-auto max-w-full rounded-xl bg-ink" />
            <Boxes {...view} />
          </div>
        </div>
        <p className="mt-2 tabular-nums">{t.patrolStats(frames, queue.length)}</p>
        <p role="status" className="text-sm">{gps(t)}</p>
      </div>

      {phase === "review" && (
        <section>
          <h3 className="font-bold">{t.reviewTitle(queue.length)}</h3>
          <p className="mb-3 text-sm text-soft">{queue.length ? t.reviewNote : t.reviewNone}</p>
          <ul className="flex flex-col gap-4">
            {queue.map((c, i) => <Review key={c.id} c={c} n={i + 1} t={t} onNo={() => drop(c.id)} onYes={(h) => { onSave(h); drop(c.id); }} />)}
          </ul>
        </section>
      )}
    </Modal>
  );
}

function Review({ c, n, t, onYes, onNo }: { c: Candidate; n: number; t: Strings; onYes: (h: NewHeap) => void; onNo: () => void }) {
  const [f, setF] = useState<Fields>({ size: null, days: null, water: null });
  const missing = [!f.size && t.need.size, f.days === null && t.need.days, f.water === null && t.need.water].filter(Boolean);
  const save = () => {
    if (!f.size || f.days === null || f.water === null) return;
    onYes({ lat: c.p[0], lng: c.p[1], size: f.size, days: f.days, water: f.water, before: c.thumb });
  };
  return (
    <li className="flex flex-col gap-4 rounded-xl border border-rule p-3">
      <p><b>{t.candidate(n)}</b> · <span className="text-sm">{t.within(c.accuracy)}</span></p>
      {/* eslint-disable-next-line @next/next/no-img-element -- small data URL */}
      {c.thumb && <img src={c.thumb} alt={t.candidateAlt} className="w-full max-w-80 rounded-lg" />}
      <button onClick={onNo} className="min-h-11 rounded-xl border border-rule px-3 font-semibold">{t.notHeap}</button>
      <HeapFields t={t} value={f} onChange={setF} />
      <div>
        {missing.length > 0 && <p id={`need-${c.id}`} className="mb-2 text-sm">{t.missing} {missing.join(", ")}</p>}
        <button onClick={save} aria-disabled={missing.length > 0} aria-describedby={missing.length ? `need-${c.id}` : undefined} className="min-h-12 w-full rounded-xl bg-brand px-3 font-bold text-white aria-disabled:bg-rule aria-disabled:text-ink">{t.addHeap}</button>
      </div>
    </li>
  );
}
